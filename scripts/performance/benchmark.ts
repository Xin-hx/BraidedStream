import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, release, totalmem } from "node:os";
import { chromium } from "playwright-core";
import { build } from "vite";
import type { InputDataset } from "braided-stream/core";
import { convertCovidCase } from "../../examples/converters/covidConverter";
import { convertTcmCase } from "../../examples/converters/tcmConverter";
import type { measure } from "./browser";

const warmups = 2;
const repeats = 9;
const viewport = { width: 1180, height: 620 };
const output = "artifacts/performance";
const tcmSource = process.env.TCM_BENCHMARK_FILE ?? "examples/data/private/TCMRecord.csv";
const covid = convertCovidCase(readFileSync("examples/data/covid_inc_case_trained_members.json", "utf8"));
const tcm = convertTcmCase(readFileSync(tcmSource, "utf8"));

function workload(dataset: InputDataset, members: Readonly<Record<string, readonly (readonly string[])[]>>) {
  const cells = dataset.layers.flatMap(layer => layer.measures);
  const membership = Object.values(members).flat();
  const counts = membership.map(cell => cell.length).filter(count => count > 0);
  return {
    categories: dataset.layers.length,
    timePoints: dataset.times.length,
    cells: cells.length,
    populatedCells: cells.filter(Boolean).length,
    uniqueMembers: new Set(membership.flat()).size,
    membersPerCellMin: Math.min(...counts),
    membersPerCellMax: Math.max(...counts),
    memberObservations: counts.reduce((total, count) => total + count, 0),
    measureComponents: cells.reduce((total, cell) => total + (cell?.components.length ?? 0), 0),
  };
}

const cases = [
  { id: "COVID-19", dataset: covid.dataset, workload: workload(covid.dataset, covid.metadata.modelNames) },
  { id: "TCM", dataset: tcm.dataset, workload: workload(tcm.dataset, tcm.metadata.patientIds) },
];

const bundle = await build({
  configFile: false,
  logLevel: "error",
  build: {
    write: false,
    lib: { entry: "scripts/performance/browser.ts", name: "braidedBenchmark", formats: ["iife"] },
  },
});
const chunk = Array.isArray(bundle) && bundle[0]?.output.find(item => item.type === "chunk" && item.isEntry);
if (!chunk || chunk.type !== "chunk") throw new Error("Browser benchmark bundle missing");

type BrowserMeasure = typeof measure;
type Timing = Awaited<ReturnType<BrowserMeasure>>;
type Trial = Timing & { case: string; order: string; repetition: number; warmup: boolean };
const timings: (keyof Timing)[] = ["analysisMs", "tpidMs", "geometryMs", "computeMs", "svgMs", "renderMs", "totalMs"];
const trials: Trial[] = [];
const orderNames = ["Input", "TPID"];
const css = readFileSync("packages/braided-stream/dist/style.css", "utf8");
const browser = await chromium.launch({ headless: true, executablePath: process.env.BENCHMARK_CHROMIUM });
const chromiumVersion = browser.version();
try {
  // The harness has no HTTP server. Only the converted dataset enters the local browser.
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, offline: true });
  await page.setContent("<!doctype html><style>body{margin:0}svg{display:block}</style>");
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: chunk.code });
  for (const { id, dataset } of cases) {
    await page.evaluate(dataset => {
      Object.assign(globalThis, { benchmarkDataset: dataset });
    }, dataset);
    for (let trial = 0; trial < warmups + repeats; trial += 1) {
      for (const mode of trial % 2 === 0 ? [0, 1] : [1, 0]) {
        const timing = await page.evaluate(computeTpid => {
          const { braidedBenchmark, benchmarkDataset } = globalThis as typeof globalThis & {
            braidedBenchmark: { measure: BrowserMeasure };
            benchmarkDataset: InputDataset;
          };
          return braidedBenchmark.measure(benchmarkDataset, computeTpid);
        }, mode === 1);
        const warmup = trial < warmups;
        const repetition = warmup ? trial + 1 : trial - warmups + 1;
        trials.push({ case: id, order: orderNames[mode], repetition, warmup, ...timing });
        console.log(`${id} ${orderNames[mode]} ${warmup ? "warmup" : "trial"} ${repetition}: ${timing.totalMs.toFixed(1)} ms`);
      }
    }
  }
} finally {
  await browser.close();
}

function quantile(sorted: number[], fraction: number) {
  const index = (sorted.length - 1) * fraction;
  const lower = Math.floor(index);
  return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower);
}

const summary = cases.flatMap(({ id, workload }) => orderNames.map(order => {
  const retained = trials.filter(trial => trial.case === id && trial.order === order && !trial.warmup);
  if (retained.length !== repeats) throw new Error("Missing benchmark repetitions");
  const results = Object.fromEntries(timings.map(metric => {
    const sorted = retained.map(trial => trial[metric]).sort((a, b) => a - b);
    return [metric, { median: quantile(sorted, 0.5), q1: quantile(sorted, 0.25), q3: quantile(sorted, 0.75) }];
  }));
  return { case: id, order, ...workload, results };
}));
const environment = {
  platform: process.platform, osRelease: release(), cpu: cpus()[0].model,
  ramGiB: Math.round(totalmem() / 1024 ** 3), node: process.version,
  chromiumVersion, viewport, deviceScaleFactor: 1, warmups, repeats,
};

mkdirSync(output, { recursive: true });
writeFileSync(`${output}/results.json`, JSON.stringify({ environment, summary, trials }, null, 2) + "\n");
const csv = [
  ["case", "order", "repetition", "warmup", ...timings],
  ...trials.map(trial => [trial.case, trial.order, trial.repetition, trial.warmup, ...timings.map(metric => trial[metric].toFixed(3))]),
].map(row => row.join(",")).join("\n");
writeFileSync(`${output}/trials.csv`, csv + "\n");
console.log(`Wrote ${output}/results.json and ${output}/trials.csv`);
