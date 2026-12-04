import { computed, onBeforeUnmount, reactive, shallowRef, watch } from "vue";
import type { InputDataset, PipelineResult } from "braided-stream/core";
import type { RenderOptions, DisplayLayer, HoverEvent } from "braided-stream";
import { TCM_COLORS } from "../../../examples/converters/tcmConverter";
import { loadAppearance, saveAppearance } from "../lib/appearance";
import { createAnalysisTask, type ImportAcceptance, type AnalysisResult } from "../lib/analysis-task";

const formatIllustrationTime = (time: string) => Number(time).toFixed(3);

const datasets = {
  illustration: { path: "dataset/illustration.csv" },
  tcm: { path: "dataset/TCMRecord.csv" },
  "covid-inc": { path: "dataset/covid_inc_case_trained_members.json" },
};
interface LoadedData {
  dataset: InputDataset;
  layers: DisplayLayer[];
}

export function useWorkspace() {
  const model = reactive({
    datasetId: "illustration" as keyof typeof datasets | "custom",
    customName: "", customAvailable: false, computing: false,
    data: shallowRef<LoadedData | null>(null), result: shallowRef<PipelineResult | null>(null),
    envelope: true, branching: true, baseline: "wiggle" as "wiggle" | "sine", bandwidthRatio: 0.3,
    smoothContours: true, showEnvelopeStroke: false, showRepresentativeStroke: false,
    showTimeCell: false, showBranchStroke: false, showYAxis: true,
    selectedLayer: null as string | null,
    start: 0, end: 1, sort: "tpid" as "tpid" | "category",
    appearance: loadAppearance(), status: "", error: "", loading: false, perfMs: 0,
    panelCollapsed: false, legendVisible: true, legendMinimized: false,
    hover: shallowRef<HoverEvent | null>(null),
  });
  const customData = shallowRef<LoadedData | null>(null);
  const analysisTask = createAnalysisTask();
  let computeVersion = 0;
  let primed: { data: LoadedData; analysis: AnalysisResult; key: string } | undefined;
  const analysisOptions = computed<import("braided-stream/core").PipelineOptions>(() => ({
    baselineMode: model.baseline,
    bandwidthRatio: model.bandwidthRatio, debug: true,
    envelope: model.envelope, branching: model.branching,
  }));
  const analysisKey = () => JSON.stringify([analysisOptions.value, model.sort]);
  let version = 0;
  let controller: AbortController | undefined;

  async function loadData() {
    const current = ++version;
    controller?.abort();
    analysisTask.cancel(); computeVersion++; model.computing = false;
    controller = new AbortController();
    const id = model.datasetId;
    model.loading = true;
    model.error = "";
    model.hover = null;
    // Do not display the previous dataset under the newly selected dataset's labels.
    model.data = null;
    model.result = null;
    try {
      if (id === "custom") {
        if (!customData.value) throw new Error("Import a file before choosing custom data.");
        model.data = customData.value;
        model.start = 0; model.end = customData.value.dataset.times.length - 1; model.selectedLayer = null;
        return;
      }
      if (id === "tcm" && !__LOCAL_TCM__) throw new Error("TCM records are available only in a local development session");
      const spec = datasets[id];
      const response = await fetch(spec.path, { signal: controller.signal });
      if (!response.ok) throw new Error(`failed to load ${spec.path}: ${response.status}`);
      const text = await response.text();
      if (current !== version) return;
      const key = analysisKey();
      model.computing = true;
      const analysis = await analysisTask.run({ example: { id, text, sort: model.sort }, options: analysisOptions.value });
      if (current !== version) return;
      const converted = analysis.converted!;
      model.start = 0;
      model.end = converted.dataset.times.length - 1;
      model.selectedLayer = null;
      const loaded: LoadedData = {
        dataset: converted.dataset,
        layers: converted.dataset.layers.map(layer => ({ id: layer.id,
          ...(id === "tcm" && Object.hasOwn(TCM_COLORS, layer.id) ? { color: TCM_COLORS[layer.id] } : {}) })),
      };
      primed = { data: loaded, analysis, key };
      model.data = loaded;
    } catch (error) {
      if (current !== version || (error instanceof Error && error.name === "AbortError")) return;
      model.error = error instanceof Error ? error.message : String(error);
    } finally {
      if (current === version) { model.loading = false; model.computing = false; }
    }
  }

  watch(() => model.datasetId, loadData, { immediate: true, flush: "sync" });
  watch(() => [model.data, model.baseline, model.bandwidthRatio, model.sort, model.envelope, model.branching], async () => {
    const current = ++computeVersion;
    const source = model.data;
    if (!source?.dataset.layers.some(layer => layer.measures.some(measure => measure !== null))) {
      model.computing = false;
      return;
    }
    model.hover = null;
    model.computing = true;
    try {
      const options = { ...analysisOptions.value, layoutOrder: model.sort === "category"
        ? source.dataset.layers.map(layer => layer.id).sort((a, b) => a.localeCompare(b)) : undefined };
      let analysis: AnalysisResult;
      if (primed?.data === source && primed.key === analysisKey()) analysis = primed.analysis;
      else analysis = await analysisTask.run({ dataset: source.dataset, options });
      primed = undefined;
      if (current !== computeVersion || source !== model.data) return;
      model.result = analysis.result;
      model.perfMs = analysis.perfMs;
      model.error = "";
    } catch (error) {
      if (current !== computeVersion || (error instanceof Error && error.name === "AbortError")) return;
      model.error = error instanceof Error ? error.message : String(error);
    } finally { if (current === computeVersion) model.computing = false; }
  });
  watch(() => [model.start, model.end, model.envelope, model.branching], () => { model.hover = null; });
  watch(() => model.legendVisible, () => { model.legendMinimized = false; });
  const colors = computed(() => {
    const prefix = `${model.datasetId}:`;
    return Object.fromEntries(Object.entries(model.appearance.colors)
      .filter(([key]) => key.startsWith(prefix)).map(([key, color]) => [key.slice(prefix.length), color]));
  });
  const chartOptions = computed<RenderOptions>(() => ({
    layers: model.data?.layers, palette: model.appearance.palette, colorOverrides: colors.value,
    formatTimeTick: model.datasetId === "illustration" ? formatIllustrationTime : undefined,
    start: model.start, end: model.end, smoothContours: model.smoothContours,
    showEnvelopeStroke: model.showEnvelopeStroke, showRepresentativeStroke: model.showRepresentativeStroke,
    showTimeCell: model.showTimeCell, showBranchStroke: model.showBranchStroke, showYAxis: model.showYAxis,
    highlightLayer: model.selectedLayer,
  }));
  function save() {
    const colors = Object.fromEntries(Object.entries(model.appearance.colors).filter(([key]) => !key.startsWith("custom:")));
    model.status = saveAppearance({ palette: model.appearance.palette, colors });
  }
  function removeLayer(id: string) {
    const { data, selectedLayer } = model;
    if (!data || selectedLayer !== id) return;
    model.selectedLayer = null;
    model.hover = null;
    model.result = null;
    model.error = "";
    model.data = {
      ...data,
      dataset: { ...data.dataset, layers: data.dataset.layers.filter(layer => layer.id !== id) },
    };
  }
  function acceptImport(acceptance: ImportAcceptance) {
    const loaded: LoadedData = { dataset: acceptance.data.dataset, layers: acceptance.data.dataset.layers.map(layer => ({ id: layer.id })) };
    primed = { data: loaded, analysis: acceptance.analysis, key: analysisKey() };
    customData.value = loaded; model.customName = acceptance.name; model.customAvailable = true;
    model.appearance.colors = Object.fromEntries(Object.entries(model.appearance.colors).filter(([key]) => !key.startsWith("custom:")));
    if (model.datasetId !== "custom") model.datasetId = "custom";
    else { model.data = loaded; model.start = 0; model.end = loaded.dataset.times.length - 1; model.selectedLayer = null; model.hover = null; }
  }
  function clearImport() {
    customData.value = null; primed = undefined; model.customAvailable = false; model.customName = "";
    model.appearance.colors = Object.fromEntries(Object.entries(model.appearance.colors).filter(([key]) => !key.startsWith("custom:")));
    if (model.datasetId === "custom") model.datasetId = "illustration";
  }
  function loadDistribution(layerId: string, timeIndex: number, signal: AbortSignal) {
    const { data, result, bandwidthRatio, computing } = model;
    if (!data || !result || computing || result.options.bandwidthRatio !== bandwidthRatio) return Promise.resolve(null);
    return analysisTask.sample(data.dataset, { layerId, timeIndex, bandwidthRatio }, signal);
  }
  onBeforeUnmount(() => { version++; computeVersion++; controller?.abort(); analysisTask.cancel(); });
  return { model, colors, chartOptions, analysisOptions, save, removeLayer, acceptImport, clearImport, loadDistribution };
}
export type WorkspaceState = ReturnType<typeof useWorkspace>["model"];
export type LoadDistribution = ReturnType<typeof useWorkspace>["loadDistribution"];
