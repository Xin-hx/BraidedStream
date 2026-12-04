<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch, watchPostEffect } from "vue";
import type { LoadDistribution, WorkspaceState } from "../composables/useWorkspace";

type DistributionPlot = typeof import("./TooltipDistribution.vue").default;
const props = defineProps<{ model: WorkspaceState; loadDistribution: LoadDistribution }>();
const tooltip = ref<HTMLDivElement>();
const PlotComponent = shallowRef<DistributionPlot>();
const plot = shallowRef<InstanceType<DistributionPlot>["$props"]>();
const plotError = ref(false);
const detail = computed(() => {
  const { hover, data, result } = props.model;
  if (!hover || !data || !result) return null;
  const { timeIndex: t, layerId, sourceEvent } = hover;
  return {
    title: `${data.dataset.times[t]}${layerId ? ` · ${layerId}` : ''}`,
    x: sourceEvent.clientX,
    y: sourceEvent.clientY,
  };
});

watch([
  () => props.model.data,
  () => props.model.result,
  () => props.model.bandwidthRatio,
  () => props.model.computing,
  () => props.model.hover?.layerId,
  () => props.model.hover?.timeIndex,
], ([data, result, bandwidthRatio, computing, layerId, timeIndex], _, onCleanup) => {
  plot.value = undefined;
  plotError.value = false;
  if (!data || !result || computing || result.options.bandwidthRatio !== bandwidthRatio || !layerId || timeIndex === undefined) return;
  const point = result.braided.layers[result.layoutOrder.indexOf(layerId)]?.debug?.[timeIndex];
  if (point?.missing) return;

  const controller = new AbortController();
  const timer = window.setTimeout(async () => {
    try {
      const [module, distribution] = await Promise.all([
        import("./TooltipDistribution.vue"),
        props.loadDistribution(layerId, timeIndex, controller.signal),
      ]);
      if (controller.signal.aborted || !distribution) return;
      PlotComponent.value = module.default;
      const { envelope, branching } = result.options;
      plot.value = { data: distribution, bandwidthRatio, allocation: point, envelope, branching };
    } catch {
      if (!controller.signal.aborted) plotError.value = true;
    }
  }, 500);
  onCleanup(() => {
    window.clearTimeout(timer);
    controller.abort();
  });
});

function position() {
  const node = tooltip.value;
  const cursor = detail.value;
  if (!node || !cursor) return;
  const { width, height } = node.getBoundingClientRect();
  const gap = 14;
  const margin = 8;
  const right = window.innerWidth - width - margin;
  const bottom = window.innerHeight - height - margin;
  const left = cursor.x + gap <= right ? cursor.x + gap : cursor.x - gap - width;
  const top = cursor.y + gap <= bottom ? cursor.y + gap : cursor.y - gap - height;
  node.style.left = `${Math.max(margin, Math.min(right, left))}px`;
  node.style.top = `${Math.max(margin, Math.min(bottom, top))}px`;
}

let observer: ResizeObserver | undefined;
watchPostEffect(position);
onMounted(() => {
  if (typeof ResizeObserver !== "undefined" && tooltip.value) {
    observer = new ResizeObserver(position);
    observer.observe(tooltip.value);
  }
  window.addEventListener("resize", position);
});
onUnmounted(() => {
  observer?.disconnect();
  window.removeEventListener("resize", position);
});
</script>

<template>
  <div id="tooltip" ref="tooltip" class="tooltip" :class="{ hidden: !detail }">
    <template v-if="detail">
      <div class="tt-title">{{ detail.title }}</div>
      <component v-if="plot" :is="PlotComponent" v-bind="plot" />
      <div v-else-if="plotError" class="tt-distribution-error">Distribution unavailable</div>
    </template>
  </div>
</template>
