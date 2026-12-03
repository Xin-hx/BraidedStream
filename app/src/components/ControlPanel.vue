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
    <p class="custom-data-note">For any inquiries, please contact us at pkuimhexin@gmail.com.</p>
    </div>
  </aside>
</template>
