<script setup lang="ts">
import { computed } from "vue";
import { line, scaleLinear } from "d3";
import type { TooltipDistribution } from "../lib/tooltip-distribution";

const props = defineProps<{
  data: TooltipDistribution;
  bandwidthRatio: number;
  envelope: boolean;
  branching: boolean;
  allocation?: {
    H: number;
    deviationLow: number;
    deviationHigh: number;
    separations: readonly number[];
    gaps: readonly number[];
    actualSpace: number;
    branchMasses: readonly number[];
    branchIntervals: readonly { y0: number; y1: number }[];
  };
}>();
const left = 42;
const right = 296;
const top = 12;
const bottom = 88;
const x = computed(() => scaleLinear(props.data.domain, [left, right]));
const y = computed(() => {
  let maxDensity = 0;
  for (const bin of props.data.bins) maxDensity = Math.max(maxDensity, bin.density);
  for (const point of props.data.curve) maxDensity = Math.max(maxDensity, point[1]);
  return scaleLinear([0, maxDensity * 1.05 || 1], [bottom, top]);
});
const path = computed(() => line<[number, number]>()
  .x(([value]) => x.value(value)).y(([, density]) => y.value(density))(props.data.curve));
const formatTick = computed(() => {
  const [, high] = props.data.domain;
  return x.value.tickFormat(4, high >= 1e-4 && high < 1e5 ? "~f" : "~e");
});
const formatDensity = computed(() => y.value.tickFormat(2, "~g"));
const equalCenter = computed(() => props.data.mean === props.data.median);
const formatAmount = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const formatShare = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 0 });
const stackHeight = computed(() => props.allocation ? props.allocation.H + props.allocation.actualSpace : 0);
const allocationRows = computed(() => {
  const point = props.allocation;
  if (!point) return [];
  const gap = (label: string, raw: number, value: number, color: string) =>
    ({ label, input: formatAmount.format(raw), value, color, basin: "" });
  const rows = [gap("A−", point.deviationLow, point.gaps[0], "lower")];
  const { modes, pointMass, basinBoundaries } = props.data;
  for (const [index, { y0, y1 }] of point.branchIntervals.entries()) {
    const mode = modes[index]?.[0] ?? pointMass;
    const low = basinBoundaries[index - 1] ?? 0;
    const high = basinBoundaries[index];
    const range = `[${formatAmount.format(low)}, ${high === undefined ? "∞" : formatAmount.format(high)})`;
    rows.push({
      label: props.branching && mode !== null ? `Mode ${index + 1} · ${formatAmount.format(mode)}` : "Band",
      input: formatShare.format(point.branchMasses[index]),
      value: y1 - y0,
      color: index % 2 === 0 ? "branch" : "branch-alt",
      basin: pointMass !== null ? `{${formatAmount.format(pointMass)}}` : props.branching ? range : "[0, ∞)",
    });
    if (index < point.branchIntervals.length - 1) {
      rows.push(gap(`Gap ${index + 1}–${index + 2}`, point.separations[index], point.gaps[index + 1], "internal"));
    }
  }
  rows.push(gap("A+", point.deviationHigh, point.gaps.at(-1)!, "upper"));
  let start = 0;
  return rows.map(row => {
    const share = stackHeight.value > 0 ? row.value / stackHeight.value : 0;
    const segment = { ...row, share, start };
    start += share;
    return segment;
  });
});
</script>

<template>
  <figure class="tt-distribution">
    <svg class="tt-plot" viewBox="0 0 312 108" role="img" :aria-label="data.pointMass === null
      ? 'Histogram and KDE on a shared probability density scale with median, mean, and mode markers'
      : 'Distribution concentrated at a single value'">
      <g v-if="data.pointMass === null">
        <text :x="left" y="8">Density</text>
        <g v-for="tick in y.ticks(2)" :key="tick">
          <line class="plot-grid" :x1="left" :x2="right" :y1="y(tick)" :y2="y(tick)" />
          <text :x="left - 4" :y="y(tick) + 3" text-anchor="end">{{ formatDensity(tick) }}</text>
        </g>
        <rect v-for="bin in data.bins" :key="bin.low" class="hist-bar" :x="x(bin.low)" :y="y(bin.density)"
          :width="Math.max(0, x(bin.high) - x(bin.low) - 0.5)" :height="bottom - y(bin.density)" />
        <path class="kde-curve" :d="path ?? undefined" />
        <line class="median-line" :x1="x(data.median)" :x2="x(data.median)" :y1="top" :y2="bottom" />
        <line v-if="!equalCenter" class="mean-line" :x1="x(data.mean)" :x2="x(data.mean)" :y1="top" :y2="bottom" />
        <circle v-for="([value, density], index) in data.modes" :key="value" class="mode-dot" :cx="x(value)" :cy="y(density)" r="3">
          <title>Mode {{ index + 1 }} · {{ formatAmount.format(value) }}</title>
        </circle>
      </g>
      <g v-else>
        <line class="plot-grid" :x1="left" :x2="right" :y1="bottom" :y2="bottom" />
        <line class="kde-curve" :x1="x(data.pointMass)" :x2="x(data.pointMass)" :y1="top" :y2="bottom" />
        <circle class="mode-dot" :cx="x(data.pointMass)" :cy="top" r="3" />
      </g>
      <g v-for="tick in x.ticks(4)" :key="tick">
        <line class="plot-grid" :x1="x(tick)" :x2="x(tick)" :y1="bottom" :y2="bottom + 3" />
        <text :x="x(tick)" :y="bottom + 14" text-anchor="middle">{{ formatTick(tick) }}</text>
      </g>
    </svg>
    <figcaption v-if="data.pointMass === null" class="tt-plot-legend">
      <span><i class="hist-key" />Histogram</span>
      <span><i class="kde-key" />KDE β {{ bandwidthRatio.toFixed(2) }}</span>
      <span><i class="mode-key" />KDE modes<span v-if="!branching">· {{ data.modes.map(([value]) => formatAmount.format(value)).join(", ") }}</span></span>
      <span><i class="median-key" />{{ equalCenter ? "Median / Mean" : "Median" }} {{ formatAmount.format(data.median) }}</span>
      <span v-if="!equalCenter"><i class="mean-key" />Mean {{ formatAmount.format(data.mean) }}</span>
    </figcaption>
    <figcaption v-else class="tt-plot-legend">
      <span><i class="mode-key" />Point mass · Median / Mean / Mode {{ formatAmount.format(data.pointMass) }}</span>
    </figcaption>
  </figure>
  <section v-if="allocation" class="tt-allocation" aria-label="Stack components from bottom to top">
    <div class="tt-budget">
      <strong>Stack height · bottom to top</strong>
      <span>{{ formatAmount.format(stackHeight) }}</span>
    </div>
    <svg v-if="stackHeight > 0" class="tt-budget-strip" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
      <rect v-for="row in allocationRows" :key="row.label" :class="row.color"
        :x="100 * row.start" :width="100 * row.share" height="6" />
    </svg>
    <div class="tt-budget tt-gap-total">
      <span>{{ envelope ? "Envelope budget" : "Gap space" }}</span>
      <span>{{ formatAmount.format(allocation.actualSpace) }}</span>
    </div>
    <table class="tt-budget-values">
      <thead><tr><th scope="col">Component / basin</th><th scope="col">Raw / π</th><th scope="col">Height</th><th scope="col">Share</th></tr></thead>
      <tbody>
        <tr v-for="row in allocationRows" :key="row.label">
          <th scope="row"><i :class="row.color" />{{ row.label }}<small v-if="row.basin" class="tt-basin">{{ row.basin }}</small></th>
          <td>{{ row.input }}</td>
          <td>{{ formatAmount.format(row.value) }}</td>
          <td>{{ formatShare.format(row.share) }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.tt-distribution { margin: 8px 0 0; padding-top: 7px; border-top: 1px solid var(--line); }
.tt-plot { display: block; width: 100%; overflow: visible; }
.tt-plot text { font-size: 9px; fill: var(--muted); }
.tt-plot-legend { display: flex; flex-wrap: wrap; gap: 3px 12px; font-size: var(--font-small); }
.tt-plot-legend span { display: inline-flex; align-items: center; gap: 4px; }
.tt-plot-legend i { width: 10px; }
.plot-grid { stroke: var(--line); }
.hist-bar, .hist-key { fill: #d6e4ed; background: #d6e4ed; }
.hist-key { height: 7px; }
.kde-curve { fill: none; stroke: var(--accent); stroke-width: 1.5; }
.kde-key { border-top: 2px solid var(--accent); }
.mode-dot { fill: var(--accent); stroke: var(--background); stroke-width: 1; }
.tt-plot-legend .mode-key { width: 6px; height: 6px; border-radius: 50%; background: var(--accent); }
.median-line { stroke: var(--danger); }
.median-key { border-top: 2px solid var(--danger); }
.mean-line { stroke: #77520e; stroke-dasharray: 3 2; }
.mean-key { border-top: 2px dashed #77520e; }
.tt-allocation { margin-top: 8px; padding-top: 6px; border-top: 1px solid var(--line); font-size: var(--font-small); }
.tt-budget { display: flex; justify-content: space-between; }
.tt-gap-total { color: var(--muted); margin-bottom: 2px; }
.tt-budget-strip { display: block; width: 100%; height: 8px; border-radius: 2px; margin: 4px 0; }
.tt-budget-strip rect, .tt-budget-values i { fill: var(--segment); background: var(--segment); }
.lower { --segment: #007a78; }
.internal { --segment: #6551a1; }
.branch { --segment: #2672a5; }
.branch-alt { --segment: #5e98bd; }
.upper { --segment: #ac5728; }
.tt-budget-values { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; line-height: 1.3; }
.tt-budget-values :is(th, td) { padding: 1px 0 1px 5px; text-align: right; }
.tt-budget-values :is(td, thead th:not(:first-child)) { white-space: nowrap; }
.tt-budget-values th { font-weight: var(--font-weight-regular); }
.tt-budget-values th:first-child { padding-left: 0; text-align: left; }
.tt-budget-values thead { color: var(--muted); border-bottom: 1px solid var(--line); }
.tt-budget-values i { display: inline-block; width: 6px; height: 6px; margin-right: 5px; border-radius: 1px; vertical-align: 1px; }
.tt-basin { display: block; margin-left: 11px; color: var(--muted); font-size: 0.92em; }
</style>
