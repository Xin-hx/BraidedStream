<script setup lang="ts">
import { ref } from "vue";
import type { WorkspaceState } from "../composables/useWorkspace";
import { PanelLeftClose, PanelLeftOpen, Upload } from "@lucide/vue";
const props = defineProps<{ model: WorkspaceState }>();
defineEmits<{ download: []; import: []; clearImport: [] }>();
const localTcm = __LOCAL_TCM__;
const bandwidthRange = { min: 0.1, max: 1.5, step: 0.05 };
const bandwidthDraft = ref<number>();
function commitBandwidth(event: Event) {
  props.model.bandwidthRatio = (event.target as HTMLInputElement).valueAsNumber;
  bandwidthDraft.value = undefined;
}
const toggles = [
  ["smoothContours", "smooth", "Smooth contours", false],
  ["showEnvelopeStroke", "envelope-stroke", "Show envelope stroke", false],
  ["showBranchStroke", "branch-stroke", "Show branch stroke", true],
  ["showRepresentativeStroke", "representative-stroke", "Show representative layer stroke", false],
  ["showTimeCell", "time-cell", "Show time cell", true],
  ["showYAxis", "y-axis", "Show y-axis", false],
] as const;
</script>

<template>
  <aside id="panel" class="panel" :class="{ collapsed: model.panelCollapsed }">
    <header class="panel-header">
      <span class="brand-name">BraidedStream</span>
      <button
        class="panel-toggle"
        type="button"
        title="Toggle control panel"
        :aria-label="model.panelCollapsed ? 'Expand control panel' : 'Collapse control panel'"
        :aria-expanded="!model.panelCollapsed"
        aria-controls="panel-body"
        @click="model.panelCollapsed = !model.panelCollapsed"
      >
        <component :is="model.panelCollapsed ? PanelLeftOpen : PanelLeftClose" :size="16" aria-hidden="true" />
      </button>
    </header>
    <div id="panel-body" class="panel-body">
      <div class="p-title">Controls</div>
      <label>Dataset
        <select id="ctl-dataset" v-model="model.datasetId">
          <option value="illustration">Illustration ensembles</option>
          <option v-if="localTcm" value="tcm">TCM prescriptions (local only)</option>
          <option value="covid-inc">COVID-inc</option>
          <option v-if="model.customAvailable" value="custom">{{ model.customName }}</option>
        </select>
      </label>
      <button id="btn-import" class="import-entry" type="button" @click="$emit('import')"><Upload :size="15" />Import your data</button>
      <div v-if="model.datasetId === 'custom'" class="custom-data-note"><span>This session only</span><button type="button" @click="$emit('clearImport')">Remove data</button></div>
      <div class="bandwidth-control">
        <div class="bandwidth-values">
          <label for="ctl-bandwidth-ratio">KDE bandwidth</label>
          <output for="ctl-bandwidth-ratio" aria-live="off">{{ (bandwidthDraft ?? model.bandwidthRatio).toFixed(2) }}</output>
        </div>
        <input
          id="ctl-bandwidth-ratio"
          type="range"
          v-bind="bandwidthRange"
          :value="bandwidthDraft ?? model.bandwidthRatio"
          @input="bandwidthDraft = ($event.target as HTMLInputElement).valueAsNumber"
          @change="commitBandwidth"
        />
        <div class="bandwidth-values" aria-hidden="true">
          <span>{{ bandwidthRange.min.toFixed(2) }}</span>
          <span>{{ bandwidthRange.max.toFixed(2) }}</span>
        </div>
      </div>
      <label>Baseline
        <select id="ctl-baseline" v-model="model.baseline"><option value="wiggle">L2 wiggle</option><option value="sine">Sine (Gaussian L2)</option></select>
      </label>
      <label class="checkbox"><input id="ctl-envelope" v-model="model.envelope" type="checkbox" />Envelope deformation</label>
      <label class="checkbox"><input id="ctl-branching" v-model="model.branching" type="checkbox" />Mode branching</label>
      <label v-for="[key, id, label, braidedOnly] in toggles" :key="key" class="checkbox">
        <input :id="`ctl-${id}`" v-model="model[key]" type="checkbox" :disabled="braidedOnly && !model.branching" />{{ label }}
      </label>
      <label class="checkbox"><input id="ctl-legend" v-model="model.legendVisible" type="checkbox" />Show legend</label>
      <div class="actions">
        <button id="btn-svg" :disabled="!model.result" @click="$emit('download')">Export SVG</button>
      </div>
      <a
        class="panel-github"
        href="https://github.com/Xin-hx/BraidedStream"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="BraidedStream on GitHub (opens in a new tab)"
        title="BraidedStream on GitHub"
      >
        <svg viewBox="0 0 16 16" width="18" height="18" fill="currentColor" aria-hidden="true">
          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.65 7.65 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8 8 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
        </svg>
      </a>
    </div>
  </aside>
</template>
