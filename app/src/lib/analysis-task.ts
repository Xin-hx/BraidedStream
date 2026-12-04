import type { InputDataset, PipelineOptions, PipelineResult, ProbabilityMeasure } from "braided-stream/core";
import type { ImportedData } from "./import-data";
import type { TooltipDistribution } from "./tooltip-distribution";
import { createWorkerTask } from "./worker-task";
export type ExampleId = "illustration" | "tcm" | "covid-inc";
export type ExampleSource = { id: ExampleId; text: string; sort?: "tpid" | "category" };
export type AnalysisRequest = ({ dataset: InputDataset } | { example: ExampleSource }) & { options: PipelineOptions };
export interface WorkerAnalysisRequest { dataset?: InputDataset; example?: ExampleSource; version: number; options: PipelineOptions }
export interface WorkerDistributionRequest {
  cell: { layerId: string; timeIndex: number; bandwidthRatio: number };
  version: number;
  measure?: ProbabilityMeasure;
}
export type AnalysisWorkerRequest = WorkerAnalysisRequest | WorkerDistributionRequest;
export type AnalysisWorkerReply = AnalysisResult | { distribution: TooltipDistribution | null };
export interface AnalysisResult {
  result: PipelineResult; perfMs: number;
  converted?: { dataset: InputDataset; metadata: { sampleSize: Readonly<Record<string, readonly number[]>> } };
}
export interface ImportAcceptance { name: string; data: ImportedData; analysis: AnalysisResult }
export function createAnalysisTask() {
  const worker = createWorkerTask<AnalysisWorkerRequest, AnalysisWorkerReply>(() => new Worker(new URL("../workers/analysis.worker.ts", import.meta.url), { type: "module" }));
  type Job = { request: AnalysisRequest; resolve: (result: AnalysisResult) => void; reject: (error: unknown) => void };
  let running: Job | undefined;
  let queued: Job | undefined;
  let registered: object | undefined;
  let sampling: Promise<TooltipDistribution | null> | undefined;
  let version = 0;
  const aborted = () => new DOMException("Cancelled", "AbortError");
  async function start(job: Job) {
    running = job;
    if (sampling) await sampling.catch(() => null);
    if (running !== job) return;
    const source = "dataset" in job.request ? job.request.dataset : job.request.example;
    const changed = source !== registered;
    if (changed) { version++; registered = source; }
    const payload: WorkerAnalysisRequest = { version, options: job.request.options,
      ...(changed ? "dataset" in job.request ? { dataset: job.request.dataset } : { example: job.request.example } : {}) };
    try {
      const result = await worker.run(payload);
      if (running !== job) return;
      if (!("result" in result)) throw new Error("Expected a layout result.");
      if (result.converted) registered = result.converted.dataset;
      job.resolve(result);
    } catch (error) {
      if (running !== job) return;
      registered = undefined; job.reject(error);
    } finally {
      if (running === job) {
        running = undefined;
        const next = queued; queued = undefined;
        if (next) void start(next);
      }
    }
  }
  return {
    async sample(dataset: InputDataset, cell: WorkerDistributionRequest["cell"], signal: AbortSignal) {
      if (sampling) await sampling.catch(() => null);
      if (running || signal.aborted) return null;
      const measure = dataset.layers.find(layer => layer.id === cell.layerId)?.measures[cell.timeIndex];
      if (!measure) return null;
      const pending = worker.run({ cell, version, ...(dataset === registered ? {} : { measure }) })
        .then(reply => "distribution" in reply ? reply.distribution : null)
        .catch(error => { if (sampling === pending) registered = undefined; throw error; })
        .finally(() => { if (sampling === pending) sampling = undefined; });
      sampling = pending;
      return pending;
    },
    run(request: AnalysisRequest): Promise<AnalysisResult> {
      return new Promise((resolve, reject) => {
        const job = { request, resolve, reject };
        if (running) {
          running.reject(aborted()); queued?.reject(aborted()); queued = job;
        } else void start(job);
      });
    },
    cancel() {
      running?.reject(aborted()); queued?.reject(aborted());
      running = undefined; queued = undefined; registered = undefined; sampling = undefined; worker.cancel();
    },
  };
}
