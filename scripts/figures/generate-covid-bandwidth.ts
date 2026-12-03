import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { buildAnalysisDistribution, preparePipeline } from "braided-stream/core";
import {
  COVID_BANDWIDTH, COVID_SNAPSHOTS, loadCovidFigureData, writeCovidBandwidthFigures, writeCsv,
} from "./generate-example-common";

const selection = loadCovidFigureData();
const { data, start, end } = selection;
const panelBetas = [0.20, COVID_BANDWIDTH, 0.40, 0.50, 0.60, 0.70, 0.80];
const betas = Array.from({ length: 141 }, (_, index) => (20 + index) / 200);
const cells = data.layers.flatMap(({ id, measures }) =>
  measures.slice(start, end + 1).map((measure, offset) => ({ id, measure, date: data.times[start + offset] })));
const focusDate = COVID_SNAPSHOTS[1];

const sweep = betas.map((beta) => cells.map(({ id, measure, date }) => {
  const result = buildAnalysisDistribution(measure, beta);
  assert.ok(result, `Missing COVID distribution for ${id} on ${date}`);
  const { modes, bandwidth } = result.summary;
  return { beta, id, date, bandwidth, modes };
}));
const reference = betas.indexOf(COVID_BANDWIDTH);
const referenceCells = sweep[reference];
const summary = sweep.map((row) => {
  const counts = row.map(({ modes }) => modes.length);
  const matches = counts.map((count, index) => count === referenceCells[index].modes.length);
  const massShifts = row.flatMap(({ modes }, index) => matches[index]
    ? [modes.reduce((sum, { mass }, mode) => sum + Math.abs(mass - referenceCells[index].modes[mode].mass), 0) / 2]
    : []);
  return {
    beta: row[0].beta,
    total: counts.reduce((sum, count) => sum + count, 0),
    multimodal: counts.filter((count) => count > 1).length,
    matching: matches.filter(Boolean).length,
    focusMatches: row.every(({ date }, index) => date !== focusDate || matches[index]),
    focusCounts: row.flatMap(({ date }, index) => date === focusDate ? [counts[index]] : []),
    meanMassShift: massShifts.length ? massShifts.reduce((sum, shift) => sum + shift, 0) / massShifts.length : null,
  };
});

// A sampled interval containing the paper setting, with no failed grid point inside it.
function interval(accepts: (point: typeof summary[number]) => boolean) {
  let first = reference;
  let last = reference;
  while (first > 0 && accepts(summary[first - 1])) first -= 1;
  while (last < summary.length - 1 && accepts(summary[last + 1])) last += 1;
  return `[${betas[first].toFixed(3)}, ${betas[last].toFixed(3)}]`;
}

const exactInterval = interval(({ matching }) => matching === cells.length);
const focusInterval = interval(({ focusMatches }) => focusMatches);
const workingInterval = interval(({ matching, focusMatches }) => focusMatches && matching >= .90 * cells.length);
const countIncreases = sweep.slice(1).reduce((sum, row, step) =>
  sum + row.filter(({ modes }, index) => modes.length > sweep[step][index].modes.length).length, 0);

const pipeline = preparePipeline(data.dataset);
const paper = pipeline.run({ bandwidthRatio: COVID_BANDWIDTH, baselineMode: "wiggle", debug: true });
const results = panelBetas.map((beta) => beta === COVID_BANDWIDTH ? paper : pipeline.run({
  bandwidthRatio: beta, baselineMode: "wiggle", layoutOrder: paper.layoutOrder, debug: true,
}));
results.forEach((result) => {
  assert.deepEqual(result.layoutOrder, paper.layoutOrder);
  const row = sweep[betas.indexOf(result.options.bandwidthRatio)];
  for (const { id, date, modes } of row) {
    const layer = result.braided.layers.find(({ layerId }) => layerId === id)!;
    const point = layer.debug![data.times.indexOf(date)];
    assert.equal(point.branchCount, modes.length, `Sweep and figure disagree for ${id} on ${date}`);
    point.branchMasses.forEach((mass, index) => assert.ok(Math.abs(mass - modes[index].mass) < 1e-10));
  }
});

mkdirSync("artifacts/figures", { recursive: true });
writeCovidBandwidthFigures(selection, results);
writeCsv("covid-bandwidth-sweep.csv", sweep.flatMap((row) => row.map(({ beta, id, date, bandwidth, modes }, index) => ({
  beta,
  state: id,
  target_date: date,
  bandwidth,
  branch_count: modes.length,
  reference_branch_count: referenceCells[index].modes.length,
  branch_masses: modes.map(({ mass }) => mass).join(";"),
  mode_locations: modes.map(({ location }) => location).join(";"),
}))));

const panelSummary = summary.filter(({ beta }) => panelBetas.includes(beta));
const focusStates = referenceCells.filter(({ date }) => date === focusDate).map(({ id }) => id);
const report = `# COVID-19 bandwidth sensitivity

The analysis covers ${data.times[start]} through ${data.times[end]}, inclusive (${data.layers.length} states × ${end - start + 1} observed weeks, ${cells.length} state–weeks). The sweep evaluates the reflected KDE at ${betas.length} values from ${betas[0].toFixed(3)} to ${betas.at(-1)!.toFixed(3)} in steps of 0.005. The standalone streamgraphs keep the full-series layer order at β = ${COVID_BANDWIDTH.toFixed(2)}, use the wiggle baseline, and share the date and vertical scales.

| β | Total branches | Multimodal state–weeks | Count agrees with paper | ${focusDate} branch counts | Mean basin-mass shift |
| ---: | ---: | ---: | ---: | :--- | ---: |
${panelSummary.map(({ beta, total, multimodal, matching, focusCounts, meanMassShift }) =>
    `| ${beta.toFixed(2)} | ${total} | ${multimodal}/${cells.length} | ${matching}/${cells.length} | ${focusCounts.join(", ")} | ${meanMassShift === null ? "—" : `${(100 * meanMassShift).toFixed(1)}%`} |`).join("\n")}

The ${focusDate} counts are listed in this state order: ${focusStates.join(", ")}. Mean basin-mass shift is the average of ½ Σ |pⱼ(β) − pⱼ(0.30)| over state–weeks whose counts agree at both settings, with basins ordered by peak location. The set of cells in this average can vary by β.

- **${exactInterval}** preserves all ${cells.length} detected branch counts at the sampled β values.
- **${workingInterval}** preserves every ${focusDate} count and at least 90% of the state–week counts. This is a working range for reproducing the paper's branch-count pattern under that explicit tolerance.
- **${focusInterval}** preserves every ${focusDate} count at the sampled β values.

Each interval is the largest consecutive run of tested β values containing ${COVID_BANDWIDTH.toFixed(2)} that meets its criterion. The endpoints have grid resolution 0.005, and these criteria measure agreement with the paper's chosen scales. Establishing an optimal bandwidth for a population density would require a separate statistical objective or validation target. Matching counts can coexist with shifts in peak locations or branch thickness.

For a fixed state–week, reflection is equivalent to Gaussian convolution of the even extension of the input measure, restricted to nonnegative values. In continuous one-dimensional Gaussian scale space, increasing the scale cannot create new extrema. An interior mode can merge with an adjacent minimum at a critical scale, where the first and second spatial derivatives of the smoothed density both vanish. At the reflection boundary the first derivative is already zero by symmetry, and the boundary can change from a maximum to a minimum as the second derivative crosses zero. The sweep uses the paper's numerical peak detector and observed ${countIncreases} upward count steps across ${(sweep.length - 1) * cells.length} adjacent state–week comparisons. The detector samples a β-dependent spatial grid, so these results describe the displayed branch counts at the tested settings.

Each \`covid-bandwidth/beta-X.XX/\` directory contains a standalone streamgraph and one KDE per state and original snapshot date (${COVID_SNAPSHOTS.join(", ")}). For a given state and date, all seven KDEs share the same x and density axes. The upper x limit is the largest 99.5th percentile across the seven settings.

${panelBetas.map((beta) => `[β = ${beta.toFixed(2)} branches](covid-bandwidth/beta-${beta.toFixed(2)}/branches.svg)`).join(" · ")}

[State–week sweep data](covid-bandwidth-sweep.csv)
`;
writeFileSync("artifacts/figures/covid-bandwidth-report.md", report, "utf8");
console.log(`Wrote ${panelBetas.length} streamgraphs and ${panelBetas.length * data.layers.length * COVID_SNAPSHOTS.length} KDEs under artifacts/figures/covid-bandwidth, plus the sweep and report. Working range ${workingInterval}.`);
