import { renderChart, runPipeline, type InputDataset } from "braided-stream";

const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

export async function measure(dataset: InputDataset, computeTpid: boolean) {
  // Each trial starts with a fresh pipeline and a fresh attached SVG.
  document.body.replaceChildren();
  await nextFrame();
  await nextFrame();
  let analysisEnd = 0;
  let tpidEnd = 0;
  const start = performance.now();
  const result = runPipeline(dataset, {
    baselineMode: "wiggle", bandwidthRatio: 0.3, computeTpid,
    onPhase(phase) {
      if (phase === "analysis") analysisEnd = performance.now();
      else tpidEnd = performance.now();
    },
  });
  const computationEnd = performance.now();
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  document.body.append(svg);
  renderChart(svg, {
    layers: dataset.layers, times: dataset.times, result,
    start: 0, end: dataset.times.length - 1,
    smoothContours: true, showEnvelopeStroke: true, showRepresentativeStroke: true,
    showTimeCell: false, showBranchStroke: false, showYAxis: false,
    hover: null, highlightLayer: null,
  });
  const svgEnd = performance.now();
  // A frame can be rendered between the two callbacks.
  await nextFrame();
  await nextFrame();
  const frameEnd = performance.now();

  const layerPaths = [...svg.querySelectorAll("g.layers path.layer")];
  const allPaths = [...svg.querySelectorAll("g.layers path")];
  if (document.visibilityState !== "visible" || svg.getBoundingClientRect().height <= 0 ||
      layerPaths.length !== dataset.layers.length || !layerPaths.some(path => path.getAttribute("d")) ||
      allPaths.some(path => /NaN|Infinity/.test(path.getAttribute("d") ?? ""))) {
    throw new Error("The SVG did not render with valid layer paths");
  }
  const expectedOrder = computeTpid ? result.pid.order : dataset.layers.map(layer => layer.id);
  if (result.pid.defined !== computeTpid ||
      expectedOrder.some((id, index) => result.layoutOrder[index] !== id) ||
      !(start <= analysisEnd && analysisEnd <= tpidEnd && tpidEnd <= computationEnd)) {
    throw new Error("Unexpected TPID mode, layer order, or timing boundaries");
  }
  return {
    analysisMs: analysisEnd - start,
    tpidMs: computeTpid ? tpidEnd - analysisEnd : 0,
    geometryMs: computationEnd - (computeTpid ? tpidEnd : analysisEnd),
    computeMs: computationEnd - start,
    svgMs: svgEnd - computationEnd,
    renderMs: frameEnd - computationEnd,
    totalMs: frameEnd - start,
  };
}
