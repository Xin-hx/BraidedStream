import { validateInput, type InputDataset } from "./input.js";
import { computeUncertainty } from "./engine/uncertainty.js";
import { computePidFromAnalysis } from "./engine/pid.js";
import { computeSineBaseline, computeWiggleBaseline } from "./engine/baseline.js";
import {
  DEFAULT_BRAIDED_STREAM_OPTIONS,
  branchTopologyFromAnalysis,
  buildLayerSlotGeometry,
  computeAnalysisTopology,
  getBraidedQuantiles,
  prepareDistribution,
  requestDynamicSpaces,
} from "./engine/braided.js";
import { computeGeometryCosts } from "./engine/costs.js";
import type {
  BraidedStreamOptions,
  LayoutLayer,
  PipelineResult,
} from "./engine/types.js";

export interface BraidOptions {
  /** Optional bottom-to-top order. Defaults to TPID order, or input order when TPID is disabled. */
  readonly layoutOrder?: readonly string[];
  /** Set to false to skip TPID, including when layoutOrder is supplied. */
  readonly computeTpid?: boolean;
  /** Optional observer for the end of distribution analysis and TPID, respectively. */
  readonly onPhase?: (phase: "analysis" | "tpid") => void;
  readonly baselineMode?: "wiggle" | "sine";
  readonly bandwidthRatio?: number;
  readonly debug?: boolean;
  readonly envelope?: boolean;
  readonly branching?: boolean;
}
export type PipelineOptions = BraidOptions;

/** Convenience entry point for a single layout. */
export function runPipeline(dataset: InputDataset, options: PipelineOptions = {}): PipelineResult {
  return preparePipeline(dataset).run(options);
}

/** Owns a validated snapshot and reuses raw statistics and the latest bandwidth analysis. */
export function preparePipeline(dataset: InputDataset) {
  const valid = validateInput(dataset);
  const ids = valid.layers.map((layer) => layer.id);
  const statistics = valid.layers.map(layer => layer.measures.map(measure => measure ? prepareDistribution(measure) : null));
  const quantiles = statistics.map(layer => layer.map(cell => cell?.quantiles ?? getBraidedQuantiles(null)));
  const uncertainty = computeUncertainty(statistics.map(layer => layer.map(cell => cell?.quantiles ?? null)), 1e-9, 0);
  let cached: {
    bandwidth: number;
    analysis: ReturnType<typeof computeAnalysisTopology>;
    pid?: ReturnType<typeof computePidFromAnalysis>;
  } | undefined;
  /** Read one cell from the latest bandwidth analysis without re-running the layout. */
  function analyzedCell(layerId: string, timeIndex: number, bandwidthRatio: number) {
    if (cached?.bandwidth !== bandwidthRatio) return null;
    const index = ids.indexOf(layerId);
    const measure = valid.layers[index]?.measures[timeIndex];
    const analysis = cached.analysis[index]?.[timeIndex];
    if (!measure || !analysis) return null;
    return {
      measure: structuredClone(measure),
      analysis: {
        ...analysis,
        summary: structuredClone(analysis.summary),
        integrationBreakpoints: [...analysis.integrationBreakpoints],
        basinBoundaries: [...analysis.basinBoundaries],
      },
    };
  }
  return { analyzedCell, run(options: PipelineOptions = {}): PipelineResult {
    const requestedOrder = options.layoutOrder ? [...options.layoutOrder] : undefined;
    if (requestedOrder && (requestedOrder.length !== ids.length ||
        new Set(requestedOrder).size !== ids.length ||
        requestedOrder.some((id) => !ids.includes(id)))) {
      throw new Error("layoutOrder must contain each layer id exactly once");
    }
    const braidedOptions: BraidedStreamOptions = {
      bandwidthRatio: options.bandwidthRatio ?? DEFAULT_BRAIDED_STREAM_OPTIONS.bandwidthRatio,
      debug: options.debug ?? DEFAULT_BRAIDED_STREAM_OPTIONS.debug,
      envelope: options.envelope ?? DEFAULT_BRAIDED_STREAM_OPTIONS.envelope,
      branching: options.branching ?? DEFAULT_BRAIDED_STREAM_OPTIONS.branching,
    };
    if (!Number.isFinite(braidedOptions.bandwidthRatio) || braidedOptions.bandwidthRatio <= 0) {
      throw new Error("braided bandwidthRatio beta must be finite and positive");
    }

    if (cached?.bandwidth !== braidedOptions.bandwidthRatio) {
      const analysis = computeAnalysisTopology(valid.layers, braidedOptions.bandwidthRatio, statistics);
      cached = { bandwidth: braidedOptions.bandwidthRatio, analysis };
    }
    const bandwidthCache = cached;
    const { analysis } = bandwidthCache;
    options.onPhase?.("analysis");
    const pid = options.computeTpid === false
      ? { depth: {}, inclusionIn: {}, inclusionOut: {}, ranking: [], order: [...ids], referenceTimeIndices: [], defined: false }
      : structuredClone(bandwidthCache.pid ??= computePidFromAnalysis(ids, analysis));
    options.onPhase?.("tpid");
    const order = requestedOrder ?? pid.order;
    const orderedIndices = order.map((id) => ids.indexOf(id));
    const orderedAnalysis = orderedIndices.map((index) => analysis[index]);
    const topology = branchTopologyFromAnalysis(orderedAnalysis);
    const orderedQuantiles = orderedIndices.map((index) => quantiles[index]);
    const orderedLayers: LayoutLayer[] = orderedIndices.map((index) => ({
      id: valid.layers[index].id,
      magnitude: analysis[index].map((cell) => cell?.summary.representative ?? 0),
    }));
    const base = baseline(orderedLayers, order, options.baselineMode);
    const h0 = h0FromLayers(orderedLayers);
    const requested = requestDynamicSpaces(topology, braidedOptions);
    const slotLayers: LayoutLayer[] = orderedLayers.map((layer, layerIndex) => ({
      id: layer.id,
      magnitude: layer.magnitude.map((value, time) => value + requested.actual[layerIndex][time]),
    }));
    const slotBase = baseline(slotLayers, order, options.baselineMode);
    const braided = buildLayerSlotGeometry(
      orderedLayers,
      orderedQuantiles,
      topology,
      slotBase,
      requested,
      braidedOptions,
    );
    return {
      validation: { ok: true, issues: [] },
      pid,
      layoutOrder: order,
      uncertainty: structuredClone(uncertainty),
      base,
      braided,
      options: braidedOptions,
      costs: computeGeometryCosts(base, braided, h0),
      yExtent: Math.max(1, ...h0),
    };
  } };
}

export function h0FromLayers(layers: readonly LayoutLayer[]): number[] {
  const height = new Array<number>(layers[0].magnitude.length).fill(0);
  for (const layer of layers) {
    for (let time = 0; time < height.length; time += 1) height[time] += layer.magnitude[time];
  }
  return height;
}

function baseline(
  layers: LayoutLayer[],
  order: string[],
  mode: PipelineOptions["baselineMode"],
) {
  return (mode ?? "wiggle") === "sine"
    ? computeSineBaseline(layers, order)
    : computeWiggleBaseline(layers, order);
}

export type { InputDataset, InputLayer, MeasureComponent, ProbabilityMeasure } from "./input.js";
export type { BraidedStreamOptions, PipelineResult } from "./engine/types.js";

export { validateInput } from "./input.js";
export { buildAnalysisDistribution } from "./engine/braided.js";
export type { AnalysisDistribution } from "./engine/braided.js";
