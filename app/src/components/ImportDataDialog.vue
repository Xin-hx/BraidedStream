<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  watch,
} from "vue";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  LoaderCircle,
  Upload,
  X,
} from "@lucide/vue";

import type { MeasureComponent, PipelineOptions } from "braided-stream/core"; // data types

import { createImportTask } from "../lib/import-task";
import {
  createAnalysisTask,
  type ImportAcceptance,
} from "../lib/analysis-task";
import {
  IMPORT_LIMITS,
  type ImportedData,
  type ImportMapping,
  type ImportPreview,
  type ImportProgress,
} from "../lib/import-data";
import { downloadBlob } from "../lib/export";

const props = defineProps<{
  options: PipelineOptions;
  sort: "tpid" | "category";
}>();
const emit = defineEmits<{
  close: [];
  import: [acceptance: ImportAcceptance];
}>();
const dialog = ref<HTMLDialogElement>();
const file = shallowRef<File>();
const preview = shallowRef<ImportPreview>();
const converted = shallowRef<ImportedData>();
const imported = ref(false);
const mapping = reactive<ImportMapping>({
  layout: "long",
  time: "",
  groups: [],
  members: [],
  representation: "ensemble",
  support: "points",
  lower: "",
  upper: "",
  values: [],
  weight: "",
  timeOrder: "auto",
  missing: "skip",
});
const sheet = ref(0),
  headerRow = ref(1),
  step = ref(0),
  busy = ref(false),
  error = ref(""),
  dragging = ref(false);
const progress = ref<ImportProgress>({ label: "" });
const readTask = createImportTask(),
  analysisTask = createAnalysisTask();
let generation = 0;
const layouts = [
  { id: "long", title: "Values in rows" },
  { id: "wide", title: "Layers in columns" },
  { id: "samples", title: "Members in columns" },
] as const;
const columnLabel = (key: string) =>
  preview.value?.columns.find((column) => column.key === key)?.label ?? "…";
const groupingRule = computed(() =>
  [
    columnLabel(mapping.time),
    ...mapping.groups.map(columnLabel),
    ...(mapping.layout === "wide" ? ["value column"] : []),
  ].join(" × "),
);
const memberRule = computed(() =>
  [
    ...(mapping.members.length ? mapping.members.map(columnLabel) : ["row"]),
    ...(mapping.layout === "samples" ? ["sample column"] : []),
  ].join(" × "),
);
const numericColumns = computed(
  () =>
    preview.value?.columns.filter(
      (column) =>
        ![mapping.time, ...mapping.groups, ...mapping.members].includes(
          column.key,
        ),
    ) ?? [],
);
const memberRange = computed(() => {
  const range = converted.value?.summary.memberRange;
  return range
    ? range[0] === range[1]
      ? String(range[0])
      : `${range[0]}–${range[1]}`
    : "—";
});
const isJson = computed(() => /\.json$/i.test(file.value?.name ?? ""));
const isWorkbook = computed(() => /\.xlsx$/i.test(file.value?.name ?? ""));
const fileSize = computed(() =>
  file.value
    ? file.value.size >= 1024 * 1024
      ? `${(file.value.size / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(1, Math.round(file.value.size / 1024))} KB`
    : "",
);
const fileSummary = computed(() =>
  preview.value
    ? preview.value.kind === "table"
      ? `${preview.value.rowCount.toLocaleString()} records · ${preview.value.columns.length} fields`
      : `${preview.value.rowCount} time points · ${preview.value.structure?.layers} categories`
    : busy.value
      ? "Reading on this device…"
      : "Could not read this file",
);
const categoryRule = computed(
  () =>
    [
      ...mapping.groups.map(columnLabel),
      ...(mapping.layout === "wide" ? ["value-column names"] : []),
    ].join(" × ") || "All data in one category",
);
const steps = computed(() => [
  {
    title: "Choose file",
    summary: file.value?.name ?? "CSV, XLSX or JSON",
    available: true,
    complete: Boolean(preview.value),
  },
  {
    title: "Define your data",
    summary:
      preview.value?.kind === "unified"
        ? "JSON structure"
        : preview.value
          ? categoryRule.value
          : "Temporal · Categorical · Distribution",
    available: Boolean(preview.value),
    complete: Boolean(converted.value),
  },
  {
    title: "Review & import",
    summary: converted.value
      ? `${converted.value.summary.times} time points · ${converted.value.summary.layers} categories · ${converted.value.summary.distributions} distributions`
      : "Check the data before visualizing",
    available: Boolean(preview.value),
    complete: imported.value,
  },
]);
const completedSteps = computed(
  () => steps.value.filter((item) => item.complete).length,
);
const reviewLayer = ref(0),
  reviewTime = ref(0);
const inspectedLayer = computed(
  () => converted.value?.dataset.layers[reviewLayer.value],
);
const inspectedCell = computed(
  () => inspectedLayer.value?.measures[reviewTime.value],
);
const inspectedParts = computed(
  () => inspectedCell.value?.components.slice(0, 3) ?? [],
);
const totalMass = computed(
  () =>
    inspectedCell.value?.components.reduce(
      (sum, component) => sum + component.mass,
      0,
    ) ?? 0,
);
const supportLabel = (component: MeasureComponent) =>
  component.kind === "atom"
    ? String(component.value)
    : `${component.low} – ${component.high}`;
const massLabel = (mass: number) =>
  `${(mass * 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
const percent = computed(() =>
  progress.value.fraction === undefined
    ? undefined
    : Math.max(0, Math.min(100, Math.round(progress.value.fraction * 100))),
);
const jsonExcerpt = computed(() =>
  converted.value
    ? JSON.stringify(
      {
        times: converted.value.dataset.times.slice(0, 3),
        layers: converted.value.dataset.layers
          .slice(0, 1)
          .map((layer) => ({
            ...layer,
            measures: layer.measures
              .slice(0, 3)
              .map((cell) =>
                cell ? { components: cell.components.slice(0, 8) } : null,
              ),
          })),
      },
      null,
      2,
    ).slice(0, 3000)
    : "",
);

watch(
  mapping,
  () => {
    converted.value = undefined;
    imported.value = false;
    error.value = "";
    reviewLayer.value = 0;
    reviewTime.value = 0;
  },
  { flush: "sync" },
);
async function goToStep(index: number) {
  if (busy.value || !steps.value[index]?.available) return;
  if (index === 2 && !converted.value) {
    await validate();
    return;
  }
  step.value = index;
  error.value = "";
}
function beforeExpand(element: Element) {
  (element as HTMLElement).style.height = "0px";
}
function expand(element: Element) {
  const panel = element as HTMLElement;
  void panel.offsetHeight;
  panel.style.height = `${panel.scrollHeight}px`;
}
function beforeCollapse(element: Element) {
  const panel = element as HTMLElement;
  panel.style.height = `${panel.getBoundingClientRect().height}px`;
  panel.inert = true;
}
function collapse(element: Element) {
  const panel = element as HTMLElement;
  void panel.offsetHeight;
  panel.style.height = "0px";
}
function resetPanel(element: Element) {
  const panel = element as HTMLElement;
  panel.style.height = "";
  panel.inert = false;
}
function afterExpand(element: Element) {
  resetPanel(element);
  element
    .closest(".import-step")
    ?.querySelector(".import-step-heading")
    ?.scrollIntoView?.({ block: "nearest" });
}
function browseFiles() {
  dialog.value?.querySelector<HTMLInputElement>('input[type="file"]')?.click();
}

async function task<T>(
  label: string,
  run: () => Promise<T>,
): Promise<T | undefined> {
  const ticket = ++generation;
  busy.value = true;
  error.value = "";
  progress.value = { label };
  try {
    const result = await run();
    return ticket === generation ? result : undefined;
  } catch (reason) {
    if (
      ticket === generation &&
      !(reason instanceof Error && reason.name === "AbortError")
    )
      error.value = reason instanceof Error ? reason.message : String(reason);
    return undefined;
  } finally {
    if (ticket === generation) busy.value = false;
  }
}
async function chooseFile(selected?: File) {
  if (!selected) return;
  readTask.cancel();
  analysisTask.cancel();
  generation++;
  busy.value = false;
  file.value = undefined;
  preview.value = undefined;
  converted.value = undefined;
  imported.value = false;
  step.value = 0;
  if (!/\.(csv|xlsx|json)$/i.test(selected.name)) {
    error.value =
      "Choose CSV, XLSX or JSON. Save legacy XLS files as XLSX first.";
    return;
  }
  if (selected.size > IMPORT_LIMITS.bytes) {
    error.value =
      "This file exceeds 25 MB. Choose a smaller file or export fewer rows.";
    return;
  }
  if (!selected.size) {
    error.value = "This file is empty.";
    return;
  }
  file.value = selected;
  const result = await task("Reading file locally", () =>
    readTask.run({ type: "read", file: selected }, (value) => {
      progress.value = value;
    }),
  );
  if (result?.type === "preview") {
    preview.value = result.preview;
    sheet.value = result.preview.sheet;
    headerRow.value = result.preview.headerRow;
    Object.assign(mapping, result.preview.mapping);
    step.value = 1;
  }
}
async function refreshPreview() {
  if (!preview.value) return;
  converted.value = undefined;
  const result = await task("Preparing preview", () =>
    readTask.run({
      type: "preview",
      sheet: sheet.value,
      headerRow: headerRow.value,
    }),
  );
  if (result?.type === "preview") {
    preview.value = result.preview;
    Object.assign(mapping, result.preview.mapping);
  }
}
async function validate() {
  if (
    preview.value?.kind === "table" &&
    (sheet.value !== preview.value.sheet ||
      headerRow.value !== preview.value.headerRow)
  ) {
    error.value =
      "Fix the worksheet/header row and refresh the preview before continuing.";
    return;
  }
  const result = await task("Validating distributions", () =>
    readTask.run(
      {
        type: "convert",
        mapping: {
          ...mapping,
          groups: [...mapping.groups],
          members: [...mapping.members],
          values: [...mapping.values],
        },
      },
      (value) => {
        progress.value = value;
      },
    ),
  );
  if (result?.type === "converted") {
    converted.value = result.data;
    reviewLayer.value = 0;
    reviewTime.value = 0;
    step.value = 2;
  }
}
async function visualize() {
  if (!converted.value || !file.value) return;
  const data = converted.value;
  const options = {
    ...props.options,
    layoutOrder:
      props.sort === "category"
        ? data.dataset.layers
          .map((layer) => layer.id)
          .sort((a, b) => a.localeCompare(b))
        : undefined,
  };
  const analysis = await task("Calculating layout on this device", () =>
    analysisTask.run({ dataset: data.dataset, options }),
  );
  if (analysis) {
    imported.value = true;
    emit("import", { name: file.value.name, data, analysis });
    close();
  }
}
function close() {
  generation++;
  readTask.cancel();
  analysisTask.cancel();
  dialog.value?.close?.();
  emit("close");
}
function drop(event: DragEvent) {
  dragging.value = false;
  if (!busy.value) void chooseFile(event.dataTransfer?.files[0]);
}
function changeLayout() {
  mapping.values =
    mapping.layout === "long" ? mapping.values.slice(0, 1) : mapping.values;
  if (mapping.layout !== "long") mapping.weight = "";
}
function claim(keys: string[], role: "time" | "groups" | "members") {
  const taken = new Set(keys.filter(Boolean));
  if (role !== "groups")
    mapping.groups = mapping.groups.filter((key) => !taken.has(key));
  if (role !== "members")
    mapping.members = mapping.members.filter((key) => !taken.has(key));
  mapping.values = mapping.values.filter((key) => !taken.has(key));
  if (taken.has(mapping.weight)) mapping.weight = "";
  if (taken.has(mapping.lower)) mapping.lower = "";
  if (taken.has(mapping.upper)) mapping.upper = "";
}
function changeRepresentation() {
  mapping.layout = "long";
  mapping.values = mapping.values.slice(0, 1);
  if (mapping.representation === "distribution") {
    mapping.members = [];
    mapping.support = mapping.lower && mapping.upper ? "intervals" : "points";
    mapping.weight ||=
      preview.value?.columns.find((col) =>
        /^(weight|mass|probability|frequency|count|权重|概率|频数)$/i.test(
          col.label,
        ),
      )?.key ?? "";
  } else mapping.support = "points";
}
function downloadNormalized() {
  downloadBlob(
    new Blob([JSON.stringify(converted.value?.dataset, null, 2)], {
      type: "application/json",
    }),
    "braided-stream-input.json",
  );
}
onMounted(() => {
  if (dialog.value?.showModal) dialog.value.showModal();
  else dialog.value?.setAttribute("open", "");
});
onBeforeUnmount(() => {
  generation++;
  readTask.cancel();
  analysisTask.cancel();
});
</script>

<template>
  <dialog ref="dialog" class="import-dialog" aria-labelledby="import-title" @cancel.prevent="close">
    <header class="import-header">
      <div class="import-heading-row">
        <h1 id="import-title">Import data</h1>
        <span class="import-completion-label">{{ completedSteps }} / 3 completed</span><button class="import-icon"
          type="button" aria-label="Close import" @click="close">
          <X :size="19" />
        </button>
      </div>
      <div class="import-completion" role="progressbar" aria-label="Import step completion"
        :aria-valuenow="completedSteps" aria-valuemin="0" aria-valuemax="3"
        :aria-valuetext="`${completedSteps} of 3 steps complete`">
        <span :style="{ transform: `scaleX(${completedSteps / 3})` }" />
      </div>
    </header>
    <div class="import-body" :aria-busy="busy">
      <div v-if="error" class="import-error" role="alert">{{ error }}</div>
      <ol class="import-steps" aria-label="Import steps">
        <li v-for="(item, index) in steps" :key="item.title" class="import-step"
          :class="{ current: step === index, complete: item.complete }"
          :aria-current="step === index ? 'step' : undefined">
          <button class="import-step-heading" type="button" :disabled="busy || !item.available || step === index"
            :aria-expanded="step === index" :aria-controls="`import-step-body-${index}`" @click="goToStep(index)">
            <span class="import-step-number">
              <Check v-if="item.complete && step !== index" :size="14" /><template v-else>{{ index + 1 }}</template>
            </span>
            <span class="import-step-copy"><strong>{{ item.title }}</strong><small v-if="step !== index">{{ item.summary
            }}</small></span>
          </button>
          <div :id="`import-step-body-${index}`">
            <Transition name="import-collapse" @before-enter="beforeExpand" @enter="expand" @after-enter="afterExpand"
              @enter-cancelled="resetPanel" @before-leave="beforeCollapse" @leave="collapse" @after-leave="resetPanel"
              @leave-cancelled="resetPanel">
              <div v-if="step === index" class="import-panel">
                <div class="import-section">
                  <template v-if="index === 0">
                    <div class="import-drop" :class="{ dragging, loaded: file }" @dragover.prevent="dragging = true"
                      @dragleave.prevent="dragging = false" @drop.prevent="drop">
                      <template v-if="!file">
                        <div class="import-file-icon">
                          <Upload :size="24" />
                        </div>
                        <h2>Drop a file here</h2>
                        <p>CSV · XLSX · JSON · Up to 25 MB</p>
                        <button class="import-primary" type="button" :disabled="busy" @click="browseFiles">
                          <FileSpreadsheet :size="16" />Choose file
                        </button>
                        <small>Processed locally · Not uploaded</small>
                      </template>
                      <div v-else class="import-selected-file">
                        <div class="import-file-icon">
                          <LoaderCircle v-if="busy" :size="24" class="import-spinning" />
                          <FileSpreadsheet v-else :size="24" />
                        </div>
                        <div class="import-file-copy">
                          <h2 :title="file.name">{{ file.name }}</h2>
                          <p>{{ fileSize }} · {{ fileSummary }}</p>
                          <small>{{
                            preview
                              ? "Ready to configure · Kept on this device"
                              : "Processed locally · Not uploaded"
                          }}</small>
                        </div>
                        <button class="import-secondary" type="button" :disabled="busy" @click="browseFiles">
                          Change file
                        </button>
                      </div>
                      <input class="import-file-input" type="file" accept=".csv,.xlsx,.json"
                        aria-label="Choose a data file" :disabled="busy" @change="
                          chooseFile(
                            ($event.target as HTMLInputElement).files?.[0],
                          );
                        ($event.target as HTMLInputElement).value = '';
                        " />
                    </div>
                  </template>

                  <template v-else-if="index === 1 && preview">
                    <div class="import-source-intro">
                      <small v-if="isJson && preview.kind === 'table'">JSON records detected ·
                        <code>{{ preview.recordPath }}</code></small>
                      <div v-if="preview.kind === 'unified'" class="import-unified">
                        <CheckCircle2 :size="17" /><span>Unified JSON detected · Roles already defined</span>
                      </div>
                      <details v-if="preview.kind === 'table'" class="import-source-preview">
                        <summary>
                          {{
                            isJson
                              ? "Preview JSON records"
                              : "Preview source table"
                          }}<span>{{
                            preview.rowCount.toLocaleString()
                          }}
                            records</span>
                        </summary>
                        <div v-if="!isJson" class="import-source-options">
                          <label v-if="isWorkbook">Worksheet<select v-model.number="sheet"
                              :disabled="busy || preview.sheets.length === 1" @change="
                                headerRow = 1;
                              refreshPreview();
                              ">
                              <option v-for="(name, sheetIndex) in preview.sheets" :key="sheetIndex"
                                :value="sheetIndex">
                                {{ name }}
                              </option>
                            </select></label>
                          <label>Header row<input v-model.number="headerRow" type="number" min="1" :disabled="busy"
                              @change="refreshPreview" /></label>
                        </div>
                        <p v-else class="import-hint">
                          Records at <code>{{ preview.recordPath }}</code>. Nested objects must be flattened or use the
                          unified
                          dataset structure.
                        </p>
                        <div class="import-table-wrap">
                          <table class="import-table">
                            <thead>
                              <tr>
                                <th>{{ isJson ? "Record" : "Row" }}</th>
                                <th v-for="col in preview.columns" :key="col.key">
                                  {{ col.label }}
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr v-for="row in preview.rows" :key="row.number">
                                <th>
                                  {{ isJson ? row.number - 1 : row.number }}
                                </th>
                                <td v-for="(cell, cellIndex) in row.cells" :key="cellIndex" :title="cell">
                                  {{ cell || "—" }}
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </details>
                      <details class="import-help">
                        <summary>Field guide</summary>
                        <div class="import-help-content">
                          <p>
                            <strong>Temporal:</strong> choose the date, year or
                            time field. Numeric and ISO dates can be sorted;
                            other labels retain their original order.
                          </p>
                          <p>
                            <strong>Categorical:</strong> select fields such as
                            region or product. Each combination creates a
                            separate layer. Leave empty to pool records into one
                            category.
                          </p>
                          <p>
                            <strong>Distribution:</strong> records with the same
                            time and category form one distribution. Use
                            ensemble values for repeated samples, or weighted
                            support points / intervals for an existing
                            distribution. Mass means probability or frequency,
                            not density height. Member IDs identify each member
                            once within a cell; leave them empty to count
                            independent records.
                          </p>
                          <p v-if="preview.kind === 'table' && isJson">
                            Each JSON object is a record. Select property names
                            below; nested objects must be flattened or converted
                            to the unified structure.
                          </p>
                          <p v-if="preview.kind === 'unified'">
                            <code>times[]</code> sets the timeline;
                            <code>layers[].id</code> names categories;
                            <code>layers[i].measures[t].components[]</code>
                            defines a cell. Use
                            <code>{ kind: "atom", value, mass }</code> for
                            points or
                            <code>{ kind: "uniform", low, high, mass }</code>
                            for intervals. A <code>null</code> measure is
                            missing data.
                          </p>
                        </div>
                      </details>
                    </div>

                    <div class="import-role-grid">
                      <section class="import-role" aria-labelledby="import-temporal-title">
                        <div class="import-role-heading">
                          <span>01</span>
                          <h3 id="import-temporal-title">Temporal</h3>
                        </div>
                        <p>
                          {{
                            preview.kind === "table"
                              ? "When does each observation occur?"
                              : "times[] · One entry per time point."
                          }}
                        </p>
                        <label v-if="preview.kind === 'table'">Time {{ isJson ? "property" : "column"
                        }}<select id="import-time" v-model="mapping.time" :disabled="busy"
                            @change="claim([mapping.time], 'time')">
                            <option value="">Choose…</option>
                            <option v-for="col in preview.columns" :key="col.key" :value="col.key">
                              {{ col.label }}
                            </option>
                          </select></label>
                        <div v-else class="import-tags">
                          <span v-for="time in preview.structure?.times.slice(0, 3)" :key="time">{{ time }}</span>
                        </div>
                        <label>Time order<select id="import-time-order" v-model="mapping.timeOrder" :disabled="busy">
                            <option value="auto">Numeric / date order</option>
                            <option value="file">Keep file order</option>
                          </select></label>
                        <small class="import-hint">Text labels keep file order.</small>
                      </section>

                      <section class="import-role" aria-labelledby="import-categorical-title">
                        <div class="import-role-heading">
                          <span>02</span>
                          <h3 id="import-categorical-title">Categorical</h3>
                        </div>
                        <p>
                          {{
                            preview.kind === "table"
                              ? "Which fields distinguish the layers?"
                              : "layers[].id · One unique ID per category."
                          }}
                        </p>
                        <template v-if="preview.kind === 'table'">
                          <fieldset class="import-values import-groups" :disabled="busy">
                            <legend>Category fields</legend>
                            <label v-for="col in preview.columns.filter(
                              (col) => col.key !== mapping.time,
                            )" :key="col.key"><input v-model="mapping.groups" type="checkbox" :value="col.key"
                                @change="claim(mapping.groups, 'groups')" />{{ col.label }}</label>
                          </fieldset>
                          <small class="import-hint">Combine fields to split categories; leave empty to
                            pool them.</small>
                        </template>
                        <div v-else class="import-tags">
                          <span v-for="id in preview.structure?.layerIds" :key="id">{{ id }}</span><small>{{
                            preview.structure?.layers }}
                            categories</small>
                        </div>
                      </section>

                      <section class="import-role" aria-labelledby="import-distribution-title">
                        <div class="import-role-heading">
                          <span>03</span>
                          <h3 id="import-distribution-title">Distribution</h3>
                        </div>
                        <p>
                          {{
                            preview.kind === "table"
                              ? "Values within each time × category."
                              : "One measure for each time × category."
                          }}
                        </p>
                        <template v-if="preview.kind === 'table'">
                          <div class="import-mapping">
                            <label>Data type<select id="import-representation" v-model="mapping.representation"
                                :disabled="busy" @change="changeRepresentation">
                                <option value="ensemble">
                                  Ensemble samples
                                </option>
                                <option value="distribution">
                                  Weighted distribution
                                </option>
                              </select></label>
                            <label v-if="mapping.representation === 'ensemble'" class="import-layouts">Value
                              layout<select v-model="mapping.layout" :disabled="busy" @change="changeLayout">
                                <option v-for="layout in layouts" :key="layout.id" :value="layout.id">
                                  {{ layout.title }}
                                </option>
                              </select></label>
                            <label v-if="mapping.representation === 'distribution'">Support<select id="import-support"
                                v-model="mapping.support" :disabled="busy">
                                <option value="points">Points</option>
                                <option value="intervals">
                                  Intervals / histogram bins
                                </option>
                              </select></label>
                          </div>
                          <div class="import-mapping">
                            <template v-if="
                              mapping.representation === 'distribution' &&
                              mapping.support === 'intervals'
                            ">
                              <label>Lower bound<select id="import-lower" v-model="mapping.lower" :disabled="busy">
                                  <option value="">Choose…</option>
                                  <option v-for="col in numericColumns.filter(
                                    (col) =>
                                      ![
                                        mapping.upper,
                                        mapping.weight,
                                      ].includes(col.key),
                                  )" :key="col.key" :value="col.key">
                                    {{ col.label }}
                                  </option>
                                </select></label>
                              <label>Upper bound<select id="import-upper" v-model="mapping.upper" :disabled="busy">
                                  <option value="">Choose…</option>
                                  <option v-for="col in numericColumns.filter(
                                    (col) =>
                                      ![
                                        mapping.lower,
                                        mapping.weight,
                                      ].includes(col.key),
                                  )" :key="col.key" :value="col.key">
                                    {{ col.label }}
                                  </option>
                                </select></label>
                            </template>
                            <label v-else-if="mapping.layout === 'long'">Value {{ isJson ? "property" : "column"
                            }}<select id="import-value" :value="mapping.values[0] ?? ''" :disabled="busy" @change="
                                mapping.values = [
                                  ($event.target as HTMLSelectElement).value,
                                ]
                                ">
                                <option value="">Choose…</option>
                                <option v-for="col in numericColumns.filter(
                                  (col) => col.key !== mapping.weight,
                                )" :key="col.key" :value="col.key">
                                  {{ col.label }}
                                </option>
                              </select></label>
                            <label v-if="mapping.layout === 'long'">{{
                              mapping.representation === "distribution"
                                ? "Mass / frequency"
                                : "Weight (optional)"
                            }}<select id="import-weight" v-model="mapping.weight" :disabled="busy">
                                <option value="">
                                  {{
                                    mapping.representation === "distribution"
                                      ? "Choose…"
                                      : "Equal weights"
                                  }}
                                </option>
                                <option v-for="col in numericColumns.filter(
                                  (col) =>
                                    !(
                                      mapping.representation ===
                                        'distribution' &&
                                        mapping.support === 'intervals'
                                        ? [mapping.lower, mapping.upper]
                                        : mapping.values
                                    ).includes(col.key),
                                )" :key="col.key" :value="col.key">
                                  {{ col.label }}
                                </option>
                              </select></label>
                          </div>
                          <fieldset v-if="mapping.layout !== 'long'" class="import-values" :disabled="busy">
                            <legend>
                              {{
                                mapping.layout === "wide"
                                  ? "Category value columns"
                                  : "Member value columns"
                              }}
                            </legend>
                            <label v-for="col in numericColumns" :key="col.key"><input v-model="mapping.values"
                                type="checkbox" :value="col.key" />{{ col.label }}</label>
                          </fieldset>
                          <details class="import-options">
                            <summary>
                              Member IDs &amp; missing values<span>{{
                                mapping.members.length
                                  ? `${mapping.members.length} ID fields`
                                  : "Optional"
                              }}</span>
                            </summary>
                            <div>
                              <fieldset v-if="mapping.representation === 'ensemble'"
                                class="import-values import-members" :disabled="busy">
                                <legend>
                                  Member ID fields
                                  <span class="import-optional">optional</span>
                                </legend>
                                <label v-for="col in preview.columns.filter(
                                  (col) =>
                                    ![
                                      mapping.time,
                                      ...mapping.groups,
                                    ].includes(col.key),
                                )" :key="col.key"><input v-model="mapping.members" type="checkbox" :value="col.key"
                                    @change="claim(mapping.members, 'members')" />{{ col.label }}</label><small>One ID
                                  per member in each
                                  cell.</small>
                              </fieldset>
                              <label>Blank values<select v-model="mapping.missing" :disabled="busy">
                                  <option value="skip">
                                    Treat blanks as missing
                                  </option>
                                  <option value="error">
                                    Stop and report blank cells
                                  </option>
                                </select></label>
                            </div>
                          </details>
                        </template>
                        <template v-else><code>layers[i].measures[t].components[]</code>
                          <p>
                            Atoms or uniform intervals with normalized masses.
                            Missing cells use <code>null</code>.
                          </p>
                        </template>
                      </section>
                    </div>
                    <dl v-if="preview.kind === 'table'" class="import-definition">
                      <div>
                        <dt>One distribution</dt>
                        <dd>{{ groupingRule }}</dd>
                      </div>
                      <div>
                        <dt>
                          {{
                            mapping.representation === "ensemble"
                              ? "One member"
                              : "Support"
                          }}
                        </dt>
                        <dd>
                          {{
                            mapping.representation === "ensemble"
                              ? memberRule
                              : mapping.support === "intervals"
                                ? `${columnLabel(mapping.lower)} → ${columnLabel(mapping.upper)}`
                                : columnLabel(mapping.values[0] ?? "")
                          }}
                        </dd>
                      </div>
                    </dl>
                  </template>

                  <template v-else-if="index === 2 && converted">
                    <div class="import-stats">
                      <div>
                        <strong>{{ converted.summary.layers }}</strong><span>Categories</span>
                      </div>
                      <div>
                        <strong>{{ converted.summary.times }}</strong><span>Time points</span>
                      </div>
                      <div>
                        <strong>{{
                          converted.summary.distributions.toLocaleString()
                        }}</strong><span>Distributions</span>
                      </div>
                      <div v-if="converted.summary.memberRange">
                        <strong>{{ memberRange }}</strong><span>Members / distribution</span>
                      </div>
                    </div>
                    <div class="import-review-grid">
                      <section class="import-review-card" aria-labelledby="review-temporal-title">
                        <div class="import-review-heading">
                          <CheckCircle2 :size="18" />
                          <h3 id="review-temporal-title">Temporal</h3>
                          <button type="button" class="import-edit" :disabled="busy" @click="goToStep(1)">
                            Edit
                          </button>
                        </div>
                        <p>
                          {{
                            preview?.kind === "unified"
                              ? "times[]"
                              : columnLabel(mapping.time)
                          }}
                          ·
                          {{
                            mapping.timeOrder === "auto"
                              ? "Numeric/date labels sorted; other labels keep file order"
                              : "File order"
                          }}
                        </p>
                        <div class="import-range">
                          <strong>{{ converted.summary.firstTime }}</strong>
                          <ArrowRight :size="14" /><strong>{{
                            converted.summary.lastTime
                          }}</strong>
                        </div>
                        <div class="import-tags">
                          <span v-for="time in converted.dataset.times.slice(0, 5)" :key="time">{{ time }}</span><small
                            v-if="converted.summary.times > 5">+{{ converted.summary.times - 5 }} more</small>
                        </div>
                      </section>
                      <section class="import-review-card" aria-labelledby="review-categorical-title">
                        <div class="import-review-heading">
                          <CheckCircle2 :size="18" />
                          <h3 id="review-categorical-title">Categorical</h3>
                          <button type="button" class="import-edit" :disabled="busy" @click="goToStep(1)">
                            Edit
                          </button>
                        </div>
                        <p>
                          {{
                            preview?.kind === "unified"
                              ? "layers[].id"
                              : categoryRule
                          }}
                          · {{ converted.summary.layers }} categories
                        </p>
                        <div class="import-tags">
                          <span v-for="layer in converted.dataset.layers.slice(
                            0,
                            5,
                          )" :key="layer.id">{{ layer.id }}</span><small v-if="converted.summary.layers > 5">+{{
                            converted.summary.layers - 5 }} more</small>
                        </div>
                      </section>
                      <section class="import-review-card import-review-distribution"
                        aria-labelledby="review-distribution-title">
                        <div class="import-review-heading">
                          <CheckCircle2 :size="18" />
                          <h3 id="review-distribution-title">Distribution</h3>
                          <button type="button" class="import-edit" :disabled="busy" @click="goToStep(1)">
                            Edit
                          </button>
                        </div>
                        <div class="import-mapping">
                          <label>Category<select id="review-category" v-model.number="reviewLayer" :disabled="busy">
                              <option v-for="(layer, layerIndex) in converted.dataset
                                .layers" :key="layer.id" :value="layerIndex">
                                {{ layer.id }}
                              </option>
                            </select></label><label>Time<select id="review-time" v-model.number="reviewTime"
                              :disabled="busy">
                              <option v-for="(time, timeIndex) in converted.dataset
                                .times" :key="time" :value="timeIndex">
                                {{ time }}
                              </option>
                            </select></label>
                        </div>
                        <template v-if="inspectedCell">
                          <div class="import-distribution-summary">
                            <span>{{ inspectedCell.components.length }} support
                              components</span><span>Total mass {{ massLabel(totalMass) }}</span>
                          </div>
                          <table class="import-distribution-table">
                            <thead>
                              <tr>
                                <th>Value / interval</th>
                                <th>Mass</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr v-for="(
component, componentIndex
                                ) in inspectedParts" :key="componentIndex">
                                <td>{{ supportLabel(component) }}</td>
                                <td>
                                  <span class="import-mass-track" aria-hidden="true"><i :style="{
                                    width: `${component.mass * 100}%`,
                                  }" /></span><span>{{ massLabel(component.mass) }}</span>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                          <small v-if="inspectedCell.components.length > 3" class="import-hint">Showing 3 of
                            {{ inspectedCell.components.length }} components.
                            Full data is available in JSON export.</small>
                        </template>
                        <p v-else class="import-hint">
                          This category/time cell is missing. Choose another
                          cell to inspect its distribution.
                        </p>
                      </section>
                    </div>
                    <p v-if="converted.summary.missingCells" class="import-hint">
                      {{ converted.summary.missingCells }} missing category/time
                      cells will remain gaps.
                    </p>
                    <ul v-if="converted.notes.length" class="import-notes">
                      <li v-for="note in converted.notes" :key="note">
                        {{ note }}
                      </li>
                    </ul>
                    <details class="import-json">
                      <summary>Input details &amp; export</summary>
                      <dl class="import-definition">
                        <div>
                          <dt>One distribution</dt>
                          <dd>
                            {{ converted.definition.grouping.join(" × ") }}
                          </dd>
                        </div>
                        <div>
                          <dt>Members / support</dt>
                          <dd>
                            {{
                              converted.definition.kind === "ensemble"
                                ? converted.definition.members.join(" × ")
                                : converted.definition.kind === "unified"
                                  ? "Defined in JSON"
                                  : `Weighted ${converted.definition.support}`
                            }}
                          </dd>
                        </div>
                      </dl>
                      <pre>{{ jsonExcerpt }}</pre>
                      <button class="import-text-button" type="button" :disabled="busy" @click="downloadNormalized">
                        <Download :size="14" />Export JSON
                      </button>
                    </details>
                  </template>
                  <div v-if="busy" class="import-progress" role="status" aria-live="polite">
                    <div>
                      <LoaderCircle :size="16" class="import-spinning" /><span>{{ progress.label }}</span><strong
                        v-if="percent !== undefined">{{ percent }}%</strong>
                    </div>
                    <progress v-if="percent !== undefined" :value="percent" max="100" :aria-label="progress.label" />
                  </div>
                  <div v-if="index === 2" class="import-step-actions">
                    <button class="import-primary" type="button" :disabled="busy" @click="visualize">
                      Import & visualize
                      <ArrowRight :size="15" />
                    </button>
                  </div>
                </div>
              </div>
            </Transition>
          </div>
        </li>
      </ol>
    </div>
  </dialog>
</template>

<style scoped>
.import-dialog {
  width: min(1100px, calc(100vw - 32px));
  max-height: min(940px, calc(100dvh - 32px));
  margin: auto;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 18px;
  background: var(--background);
  color: var(--ink);
  box-shadow: 0 24px 80px var(--shadow-color);
}

.import-dialog[open] {
  display: flex;
  flex-direction: column;
}

.import-dialog::backdrop {
  background: var(--overlay-color);
  backdrop-filter: blur(3px);
}

.import-header {
  display: grid;
  gap: 8px;
  padding: 12px 20px;
  border-bottom: 1px solid var(--line);
}

.import-heading-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.import-completion-label {
  margin-left: auto;
  color: var(--muted);
  font-size: var(--font-small);
  font-variant-numeric: tabular-nums;
}

.import-completion {
  height: 4px;
  overflow: hidden;
  border-radius: 4px;
  background: var(--accent-soft);
}

.import-completion>span {
  display: block;
  height: 100%;
  background: var(--accent);
  transform-origin: left;
  transition: transform 240ms ease;
}

.import-panel {
  overflow: hidden;
}

.import-collapse-enter-active,
.import-collapse-leave-active {
  transition:
    height 240ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 180ms ease;
}

.import-collapse-enter-from,
.import-collapse-leave-to {
  opacity: 0;
}

.import-collapse-leave-active {
  pointer-events: none;
}

.import-header h1 {
  margin: 0;
  font-size: var(--font-display);
  font-weight: var(--font-weight-emphasis);
  letter-spacing: -0.025em;
}

.import-dialog button {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: 7px;
  min-height: 36px;
  padding: 8px 13px;
  border: 1px solid transparent;
  border-radius: 8px;
  font-size: var(--font-small);
  font-weight: var(--font-weight-regular);
  cursor: pointer;
}

.import-dialog button:disabled {
  opacity: 0.45;
  cursor: wait;
}

.import-dialog button.import-icon {
  width: 32px;
  height: 32px;
  min-height: 32px;
  padding: 0;
  background: transparent;
  color: var(--muted);
}

.import-dialog button.import-icon:hover {
  background: var(--surface-subtle);
  color: var(--ink);
}

.import-dialog button.import-primary {
  background: var(--accent);
  color: var(--white);
}

.import-dialog button.import-primary:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 85%, var(--ink));
}

.import-dialog button.import-secondary {
  background: var(--background);
  border-color: var(--line);
  color: var(--muted);
}

.import-dialog button.import-secondary:hover:not(:disabled) {
  background: var(--surface-subtle);
}

.import-dialog :is(button, input, select, summary):focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

.import-body {
  min-height: 0;
  padding: 12px 20px;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

.import-steps {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--line);
  border-radius: 12px;
  overflow: hidden;
}

.import-step {
  border-bottom: 1px solid var(--line);
  scroll-margin-top: 1px;
}

.import-step:last-child {
  border-bottom: 0;
}

.import-step.current {
  box-shadow: inset 3px 0 var(--accent);
}

.import-dialog button.import-step-heading {
  display: flex;
  width: 100%;
  min-height: 44px;
  justify-content: flex-start;
  gap: 10px;
  padding: 8px 14px;
  text-align: left;
  border: 0;
  border-radius: 0;
  background: var(--surface-subtle);
  color: var(--ink);
}

.import-dialog button.import-step-heading:hover:not(:disabled) {
  background: var(--accent-soft);
}

.import-dialog button.import-step-heading:focus-visible {
  outline-offset: -3px;
}

.import-dialog button.import-step-heading:disabled {
  opacity: 1;
  cursor: default;
  color: var(--muted);
}

.import-step.current>.import-step-heading {
  background: var(--accent-soft);
  color: var(--accent);
}

.import-dialog .import-step.current>.import-step-heading:disabled {
  color: var(--accent);
}

.import-step-number {
  display: grid;
  place-items: center;
  width: 27px;
  height: 27px;
  flex: 0 0 auto;
  border: 1px solid var(--line);
  border-radius: 50%;
  background: var(--background);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.import-step.complete .import-step-number {
  color: var(--accent);
  border-color: var(--accent);
}

.import-step.current .import-step-number {
  color: var(--white);
  background: var(--accent);
  border-color: var(--accent);
}

.import-step-copy {
  display: flex;
  align-items: baseline;
  gap: 12px;
  flex: 1;
  min-width: 0;
}

.import-step-copy strong {
  flex: 0 0 auto;
  font-size: var(--font-medium);
  font-weight: var(--font-weight-emphasis);
}

.import-step-copy small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--font-small);
  color: var(--muted);
}

.import-section {
  display: grid;
  gap: 8px;
  padding: 12px 16px;
}

.import-section :is(h2, h3, p) {
  margin: 0;
}

.import-section h2 {
  font-size: var(--font-large);
  font-weight: var(--font-weight-emphasis);
}

.import-section :is(p, .import-hint) {
  color: var(--muted);
  font-size: var(--font-small);
  line-height: 1.65;
}

.import-section code {
  font:
    var(--font-weight-regular) var(--font-small)/1.6 ui-monospace,
    monospace;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.import-error {
  margin-bottom: 16px;
  padding: 12px 14px;
  background: var(--danger-soft);
  border: 1px solid var(--danger-line);
  border-radius: 9px;
  color: var(--danger);
  font-size: var(--font-small);
  overflow-wrap: anywhere;
}

.import-drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 20px 16px;
  text-align: center;
  border: 1.5px dashed var(--line);
  border-radius: 10px;
  background: var(--surface-subtle);
}

.import-drop.dragging {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.import-file-icon {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  margin-bottom: 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--background);
  color: var(--muted);
}

.import-drop p {
  margin: 7px 0 18px;
}

.import-drop small {
  margin-top: 12px;
  font-size: var(--font-small);
  color: var(--muted);
}

.import-file-input {
  display: none;
}

.import-source-intro {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 14px;
  min-width: 0;
}

.import-source-preview {
  flex: 1;
  min-width: 200px;
  padding: 7px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
}

.import-source-preview summary {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  cursor: pointer;
  font-size: var(--font-small);
  color: var(--ink);
}

.import-source-preview summary::before {
  content: "+";
  color: var(--muted);
}

.import-source-preview[open] summary::before {
  content: "−";
}

.import-source-preview summary span {
  margin-left: auto;
  color: var(--muted);
}

.import-source-preview[open] summary {
  margin-bottom: 14px;
}

.import-source-options,
.import-mapping {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.import-source-options {
  margin-bottom: 14px;
}

.import-source-preview>.import-hint {
  margin-bottom: 12px;
}

.import-role {
  display: grid;
  align-content: start;
  gap: 8px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
}

.import-role-heading {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 9px;
}

.import-role-heading>span {
  color: var(--accent);
  font-size: var(--font-small);
  font-variant-numeric: tabular-nums;
}

.import-role-heading h3,
.import-review-heading h3 {
  font-size: var(--font-medium);
  font-weight: var(--font-weight-emphasis);
}

.import-role-heading small {
  color: var(--muted);
  font-size: var(--font-small);
}

.import-section label {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 6px;
  color: var(--muted);
  font-size: var(--font-small);
}

.import-section :is(select, input[type="number"]) {
  width: 100%;
  min-width: 0;
  height: 32px;
  padding: 5px 8px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: var(--background);
  color: var(--ink);
  font-size: var(--font-small);
}

.import-section select:disabled {
  opacity: 0.6;
}

.import-table-wrap {
  max-height: 210px;
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: 7px;
}

.import-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--font-small);
  white-space: nowrap;
  text-align: left;
}

.import-table th {
  position: sticky;
  top: 0;
  background: var(--surface-subtle);
  font-weight: var(--font-weight-regular);
  color: var(--muted);
}

.import-table :is(th, td) {
  max-width: 220px;
  padding: 7px 10px;
  overflow: hidden;
  text-overflow: ellipsis;
  border-bottom: 1px solid var(--line);
}

.import-table tr:last-child :is(th, td) {
  border-bottom: 0;
}

.import-layouts,
.import-values {
  min-width: 0;
  margin: 0;
  border: 0;
}

.import-section legend {
  margin-bottom: 8px;
  font-size: var(--font-small);
  font-weight: var(--font-weight-emphasis);
  color: var(--ink);
}

.import-values {
  display: flex;
  align-content: start;
  flex-wrap: wrap;
  gap: 4px 10px;
  max-height: 118px;
  overflow: auto;
  padding: 6px 8px;
  border: 1px solid var(--line);
  border-radius: 8px;
}

.import-values label {
  flex-direction: row;
  align-items: center;
  gap: 6px;
  padding-block: 3px;
}

.import-values small {
  flex-basis: 100%;
  color: var(--muted);
  font-size: var(--font-small);
  line-height: 1.65;
}

.import-values input {
  accent-color: var(--accent);
}

.import-values legend {
  padding-inline: 4px;
}

.import-optional {
  color: var(--muted);
  font-weight: var(--font-weight-regular);
}

.import-unified {
  display: flex;
  align-items: center;
  flex: 1;
  gap: 7px;
  color: var(--muted);
  font-size: var(--font-small);
}

.import-unified>svg {
  flex: 0 0 auto;
  color: var(--accent);
}

.import-unified p {
  margin-top: 5px;
}

.import-tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}

.import-tags>span {
  padding: 3px 6px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--surface-subtle);
  color: var(--ink);
  font-size: var(--font-small);
  overflow-wrap: anywhere;
}

.import-tags>small {
  color: var(--muted);
  font-size: var(--font-small);
}

.import-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 120px), 1fr));
  border: 1px solid var(--line);
  border-radius: 9px;
  overflow: hidden;
}

.import-stats>div {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px 12px;
  border-right: 1px solid var(--line);
}

.import-stats>div:last-child {
  border-right: 0;
}

.import-stats strong {
  font-size: var(--font-display);
  font-weight: var(--font-weight-emphasis);
  font-variant-numeric: tabular-nums;
}

.import-stats span {
  color: var(--muted);
  font-size: var(--font-small);
}

.import-review-card {
  display: grid;
  align-content: start;
  gap: 8px;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 9px;
}

.import-review-heading {
  display: flex;
  align-items: center;
  gap: 8px;
}

.import-review-heading>svg {
  flex: 0 0 auto;
  color: var(--accent);
}

.import-dialog button.import-edit {
  min-height: 24px;
  margin-left: auto;
  padding: 0 4px;
  background: transparent;
  color: var(--accent);
}

.import-range {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: var(--font-small);
}

.import-range>svg {
  color: var(--muted);
}

.import-range strong {
  font-weight: var(--font-weight-regular);
}

.import-definition {
  display: grid;
  gap: 7px;
  margin: 0;
  padding: 7px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface-subtle);
  font-size: var(--font-small);
}

.import-definition>div {
  display: grid;
  grid-template-columns: 120px minmax(0, 1fr);
  gap: 10px;
}

.import-definition dt {
  color: var(--muted);
}

.import-definition dd {
  margin: 0;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.import-distribution-summary {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  font-size: var(--font-small);
  color: var(--muted);
}

.import-distribution-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--font-small);
  table-layout: fixed;
}

.import-distribution-table th {
  color: var(--muted);
  font-weight: var(--font-weight-regular);
  text-align: left;
}

.import-distribution-table :is(th, td) {
  padding: 4px 0;
  border-bottom: 1px solid var(--line);
  overflow-wrap: anywhere;
}

.import-distribution-table tr:last-child td {
  border-bottom: 0;
}

.import-distribution-table td:last-child {
  text-align: right;
  white-space: nowrap;
}

.import-mass-track {
  display: inline-block;
  width: min(100px, 40%);
  height: 5px;
  margin-right: 10px;
  vertical-align: middle;
  border-radius: 3px;
  background: var(--accent-soft);
  overflow: hidden;
}

.import-mass-track i {
  display: block;
  height: 100%;
  background: var(--accent);
}

.import-notes {
  margin: 0;
  padding-left: 18px;
  color: var(--muted);
  font-size: var(--font-small);
  line-height: 1.7;
}

.import-json {
  min-width: 0;
  font-size: var(--font-small);
  color: var(--muted);
}

.import-json summary {
  cursor: pointer;
}

.import-json pre {
  max-height: 200px;
  overflow: auto;
  padding: 12px;
  border-radius: 8px;
  background: var(--surface-subtle);
  font:
    var(--font-weight-regular) var(--font-small)/1.6 ui-monospace,
    monospace;
}

.import-dialog button.import-text-button {
  justify-self: start;
  padding-inline: 0;
  background: transparent;
  color: var(--muted);
}

.import-dialog button.import-text-button:hover {
  color: var(--accent);
}

.import-progress {
  padding: 8px 10px;
  border-top: 1px solid var(--line);
  background: var(--surface-subtle);
}

.import-progress>div {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: var(--font-small);
  color: var(--muted);
}

.import-progress strong {
  margin-left: auto;
  font-weight: var(--font-weight-regular);
}

.import-progress progress {
  width: 100%;
  height: 5px;
  margin-top: 9px;
  accent-color: var(--accent);
}

.import-spinning {
  animation: import-spin 1s linear infinite;
}

@keyframes import-spin {
  to {
    transform: rotate(360deg);
  }
}

.import-role-grid {
  display: grid;
  grid-template-columns: 0.85fr 1fr 1.65fr;
  gap: 10px;
}

.import-role .import-mapping:has(#import-lower) {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.import-definition {
  grid-template-columns: 1fr 1fr;
}

.import-definition>div {
  grid-template-columns: auto minmax(0, 1fr);
}

.import-review-grid {
  display: grid;
  grid-template-columns: 1fr 1.5fr;
  gap: 10px;
}

.import-review-distribution {
  grid-column: 2;
  grid-row: 1 / span 2;
}

.import-options {
  min-width: 0;
}

.import-options summary,
.import-help summary {
  cursor: pointer;
  color: var(--muted);
  font-size: var(--font-small);
  line-height: 1.6;
}

.import-options summary>span {
  margin-left: 6px;
  color: var(--muted);
}

.import-options>div {
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  align-items: start;
  gap: 8px;
  margin-top: 8px;
}

.import-help summary {
  color: var(--accent);
}

.import-help-content {
  display: grid;
  gap: 6px;
  padding-top: 8px;
}

.import-source-intro:has(details[open]) {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
}

.import-source-intro>small {
  color: var(--muted);
  font-size: var(--font-small);
}

.import-drop.loaded {
  padding: 14px;
  border-style: solid;
  text-align: left;
}

.import-selected-file {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
}

.import-selected-file .import-file-icon {
  flex: 0 0 auto;
  margin: 0;
  color: var(--accent);
}

.import-file-copy {
  flex: 1;
  min-width: 0;
}

.import-file-copy h2 {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.import-file-copy p {
  margin: 4px 0;
}

.import-file-copy small {
  margin: 0;
}

.import-step-actions {
  display: flex;
  justify-content: flex-end;
  padding-top: 10px;
  border-top: 1px solid var(--line);
}

@media (max-width: 850px) {
  .import-role-grid {
    grid-template-columns: 1fr 1fr;
  }

  .import-role-grid> :last-child {
    grid-column: 1 / -1;
  }
}

@media (max-width: 600px) {
  .import-dialog {
    width: calc(100vw - 16px);
    max-height: calc(100dvh - 16px);
    border-radius: 12px;
  }

  .import-header,
  .import-body {
    padding: 12px;
  }

  .import-section {
    padding: 12px;
  }

  .import-step-copy {
    display: grid;
    gap: 2px;
  }

  .import-role-grid,
  .import-review-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .import-review-distribution {
    grid-column: auto;
    grid-row: auto;
  }

  .import-source-options,
  .import-definition {
    grid-template-columns: minmax(0, 1fr);
  }

  .import-options>div {
    grid-template-columns: minmax(0, 1fr);
  }

  .import-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .import-stats>div {
    border-bottom: 1px solid var(--line);
  }

  .import-selected-file {
    flex-wrap: wrap;
  }

  .import-selected-file>button {
    margin-left: 60px;
  }

  .import-source-preview {
    min-width: 0;
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .import-spinning {
    animation: none;
  }

  .import-collapse-enter-active,
  .import-collapse-leave-active,
  .import-completion>span {
    transition: none;
  }
}
</style>
