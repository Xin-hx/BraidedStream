// @vitest-environment jsdom
import { mount, flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../src/App.vue";
import { createAnalysisProcessor } from "../src/lib/analysis-processor";
import type { AnalysisWorkerRequest } from "../src/lib/analysis-task";
import type { TaskRequest } from "../src/lib/worker-task";
const runAnalysis = vi.fn();
class AnalysisWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  process = createAnalysisProcessor();
  terminated = false;
  terminate() { this.terminated = true; }
  postMessage({ id, payload }: TaskRequest<AnalysisWorkerRequest>) {
    queueMicrotask(() => {
      if (this.terminated) return;
      runAnalysis(payload);
      try {
        const result = "cell" in payload ? { distribution: this.process.sample(payload) } : this.process(payload);
        this.onmessage?.({ data: { id, result } } as MessageEvent);
      }
      catch (error) { this.onmessage?.({ data: { id, error: String(error) } } as MessageEvent); }
    });
  }
}

type PendingFetch = {
  path: string;
  resolve: (response: { ok: boolean; status: number; text: () => Promise<string> }) => void;
  reject: (error: Error) => void;
};
const wrappers: ReturnType<typeof mount>[] = [];
function setup() {
  vi.stubGlobal("Worker", AnalysisWorker);
  vi.stubGlobal("requestAnimationFrame", undefined);
  const pending: PendingFetch[] = [];
  vi.stubGlobal("fetch", vi.fn((path: string) => new Promise((resolve, reject) => {
    pending.push({ path, resolve, reject });
  })));
  const wrapper = mount(App, { attachTo: document.body });
  wrappers.push(wrapper);
  return { wrapper, pending };
}
afterEach(() => {
  wrappers.splice(0).forEach(wrapper => wrapper.unmount());
  document.body.replaceChildren();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("Vue app consumer", () => {
  it("loads a distribution only after a stable hover and refreshes it for a new bandwidth", async () => {
    const { wrapper, pending } = setup();
    pending[0].resolve(ok("category,time,value\na,t1,1\na,t1,1\na,t1,9\na,t2,3"));
    await flushPromises();
    vi.useFakeTimers();
    const branch = wrapper.get(".branch");
    const tooltip = wrapper.get("#tooltip");
    const samples = () => runAnalysis.mock.calls.map(([request]) => request).filter(request => "cell" in request);
    await branch.trigger("mousemove", { clientX: 100, clientY: 150 });
    expect(tooltip.text()).toBe("t1 · a");
    await vi.advanceTimersByTimeAsync(300);
    await branch.trigger("mousemove", { clientX: 101, clientY: 151 });
    await vi.advanceTimersByTimeAsync(199);
    expect(samples()).toHaveLength(0);
    expect(tooltip.find(".tt-plot").exists()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await vi.dynamicImportSettled();
    expect(samples()).toHaveLength(1);
    expect(samples()[0]).not.toHaveProperty("measure");
    expect(tooltip.findAll(".hist-bar")).toHaveLength(4);
    expect(tooltip.findAll(".mode-dot")).toHaveLength(2);
    expect(tooltip.text()).toContain("KDE β 0.30");
    expect(tooltip.text()).toContain("Median 1");
    const budgetRows = () => tooltip.findAll(".tt-budget-values tbody tr").map(row =>
      row.findAll("th, td").map(cell => cell.text()));
    const budgetWidths = () => tooltip.findAll(".tt-budget-strip rect").map(rect => Number(rect.attributes("width")));
    expect(tooltip.get(".tt-budget").text()).toContain("Stack height");
    expect(tooltip.get(".tt-gap-total").text()).toContain("Envelope budget");
    const rows = budgetRows();
    expect(rows[0]).toEqual(["A−", "0", "0", "0%"]);
    expect(rows[1][0]).toMatch(/^Mode 1 · /);
    expect(rows[1].slice(1)).toEqual(["67%", "1", "18%"]);
    expect(rows[2][0]).toBe("Gap 1–2");
    expect(rows[3][0]).toMatch(/^Mode 2 · /);
    expect(rows[3].slice(1)).toEqual(["33%", "0", "9%"]);
    expect(budgetWidths()[1] + budgetWidths()[3]).toBeCloseTo(100 * 3 / 11);
    expect(rows[4].slice(0, 2)).toEqual(["A+", "3"]);
    const [firstBasin, secondBasin] = tooltip.findAll(".tt-basin").map(cell => cell.text());
    expect(firstBasin).toMatch(/^\[0, \d+\)$/);
    expect(secondBasin).toBe(`[${firstBasin.slice(4, -1)}, ∞)`);
    expect(budgetWidths().reduce((sum, width) => sum + width, 0)).toBeCloseTo(100);

    const bandwidth = wrapper.get<HTMLInputElement>("#ctl-bandwidth-ratio");
    bandwidth.element.value = "0.5";
    await bandwidth.trigger("change");
    await flushPromises();
    expect(tooltip.find(".tt-plot").exists()).toBe(false);
    await wrapper.get(".branch").trigger("mousemove", { clientX: 100, clientY: 150 });
    await vi.advanceTimersByTimeAsync(500);
    await vi.dynamicImportSettled();
    expect(tooltip.text()).toContain("KDE β 0.50");
    const surface = wrapper.get(".braided-stream-surface");
    await surface.trigger("mouseleave");
    expect(tooltip.find(".tt-plot").exists()).toBe(false);
    await wrapper.get(".branch").trigger("mousemove", { clientX: 100, clientY: 150 });
    await vi.advanceTimersByTimeAsync(499);
    await surface.trigger("mouseleave");
    await vi.advanceTimersByTimeAsync(1);
    expect(samples()).toHaveLength(2);

    await wrapper.get("#ctl-envelope").setValue(false);
    await flushPromises();
    await wrapper.get(".branch").trigger("mousemove", { clientX: 100, clientY: 150 });
    await vi.advanceTimersByTimeAsync(500);
    expect(tooltip.get(".tt-gap-total").text()).toContain("Gap space");
    const directGap = budgetRows()[2];
    expect(directGap[1]).toBe(directGap[2]);
    expect(budgetRows()[4]).toEqual(["A+", "3", "0", "0%"]);
    await wrapper.get("#ctl-branching").setValue(false);
    await flushPromises();
    await wrapper.get('#chart [data-owner-layer="a"]').trigger("mousemove", { clientX: 100, clientY: 150 });
    await vi.advanceTimersByTimeAsync(500);
    expect(budgetRows().map(row => row[0])).toEqual(["A−", "Band[0, ∞)", "A+"]);
    expect(budgetWidths()).toEqual([0, 100, 0]);
  });

  it("commits only the latest fetch and renders tooltip labels as text", async () => {
    const { wrapper, pending } = setup();
    expect(pending.map(request => request.path)).toEqual(["dataset/illustration.csv"]);
    pending.shift()!.resolve(ok("category,time,value\na,t1,1\na,t2,2"));
    await flushPromises();
    await wrapper.get("#ctl-dataset").setValue("tcm");
    await wrapper.get("#ctl-dataset").setValue("illustration");
    expect(pending.map(request => request.path)).toEqual(["dataset/TCMRecord.csv", "dataset/illustration.csv"]);
    const malicious = '<img src=x onerror="this.dataset.executed=1">';
    pending[1].resolve(ok(`category,time,value\n${malicious},t1,1\n${malicious},t2,2`));
    await flushPromises();
    pending[0].resolve(ok(tcmText()));
    await flushPromises();
    expect(wrapper.findAll(".branch").map(path => path.attributes("data-id"))).toEqual([malicious]);
    await wrapper.get(".branch").trigger("mousemove", { clientX: 100, clientY: 150 });
    expect(wrapper.get("#tooltip").text()).toContain(malicious);
    expect(wrapper.get("#tooltip").find("img").exists()).toBe(false);
    await wrapper.get(".braided-stream-surface").trigger("mouseleave");
    expect(wrapper.get("#tooltip").classes()).toContain("hidden");
    pending.length = 0;
    await wrapper.get("#ctl-dataset").setValue("covid-inc");
    pending[0].reject(new Error("controlled failure"));
    await flushPromises();
    expect(wrapper.get("#costs").text()).toContain("controlled failure");
  });

  it("updates appearance without recomputing, persists colors, and cleans up on unmount", async () => {
    const { wrapper, pending } = setup();
    pending[0].resolve(ok("category,time,value\na,t1,1\na,t2,2\nb,t1,2\nb,t2,3"));
    await flushPromises();
    const count = runAnalysis.mock.calls.length;
    const overviewPath = wrapper.get("#time-filter path").element;
    const chartPath = wrapper.get(".branch").element;
    await wrapper.get("#ctl-y-axis").setValue(false);
    expect(wrapper.get("#time-filter path").element).toBe(overviewPath);
    await wrapper.get("#ctl-legend-palette").setValue("set2");
    await wrapper.get('.legend-color[aria-label="Color for a"]').setValue("#123456");
    await wrapper.get('.legend-select[aria-label="Focus layer a"]').trigger("click");
    expect(runAnalysis.mock.calls).toHaveLength(count);
    expect(JSON.parse(localStorage.getItem("braidedstream:appearance:v1")!).colors["illustration:a"]).toBe("#123456");
    expect(wrapper.get('[data-id="a"]').attributes("fill")).toBe("#123456");
    expect(wrapper.get(".branch").element).toBe(chartPath);
    vi.useFakeTimers();
    const createObjectURL = vi.fn((_blob: Blob) => "blob:chart-test");
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function(this: HTMLAnchorElement) {
      expect(this.download).toBe("braided-streamgraph.svg");
      expect(this.href).toBe("blob:chart-test");
    });
    await wrapper.get("#btn-svg").trigger("click");
    expect(click).toHaveBeenCalledOnce();
    expect(createObjectURL.mock.calls[0][0].size).toBeGreaterThan(0);
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    const surface = wrapper.get(".braided-stream-surface").element;
    wrapper.unmount();
    wrappers.pop();
    expect(surface.isConnected).toBe(false);
  });

  it("recomputes for algorithm changes and aborts a pending load on unmount", async () => {
    const { wrapper, pending } = setup();
    const fetchMock = vi.mocked(fetch);
    pending[0].resolve(ok("category,time,value\na,t1,1\na,t2,2"));
    await flushPromises();
    const count = runAnalysis.mock.calls.length;
    const bandwidth = wrapper.get<HTMLInputElement>("#ctl-bandwidth-ratio");
    const bandwidthOutput = wrapper.get('output[for="ctl-bandwidth-ratio"]');
    expect(bandwidthOutput.text()).toBe("0.30");
    bandwidth.element.value = "0.5";
    await bandwidth.trigger("input");
    expect(bandwidth.element.valueAsNumber).toBe(0.5);
    expect(bandwidthOutput.text()).toBe("0.50");
    expect(runAnalysis.mock.calls.length).toBe(count);
    await bandwidth.trigger("change");
    expect(bandwidthOutput.text()).toBe("0.50");
    expect(runAnalysis.mock.calls.length).toBe(count + 1);
    await wrapper.get("#ctl-dataset").setValue("tcm");
    const signal = fetchMock.mock.calls.at(-1)![1]!.signal!;
    wrapper.unmount();
    wrappers.pop();
    expect(signal.aborted).toBe(true);
    pending[1].resolve(ok(tcmText()));
    await flushPromises();
    expect(runAnalysis.mock.calls.length).toBe(count + 1);
  });

  it("keeps legend order and focus consistent when collapsing, expanding and hiding", async () => {
    const { wrapper, pending } = setup();
    pending[0].resolve(ok("category,time,value\na,t1,1\na,t2,2\nb,t1,2\nb,t2,3\nc,t1,4\nc,t2,2"));
    await flushPromises();
    const names = () => wrapper.findAll(".legend-name").map(item => item.text());
    const expandedOrder = names();
    const header = wrapper.get(".legend-header").element;
    expect(wrapper.get("#legend").element.parentElement).toBe(wrapper.get(".content").element);
    await wrapper.get('[aria-label="Minimize legend"]').trigger("click");
    expect(names()).toEqual(expandedOrder);
    expect(wrapper.get(".legend-header").element).toBe(header);
    expect(wrapper.get('[aria-label="Restore legend"]').attributes("aria-expanded")).toBe("false");
    await wrapper.get('[aria-label="Focus layer a"]').trigger("click");
    expect(wrapper.get('[aria-label="Focus layer a"]').attributes("aria-pressed")).toBe("true");
    await wrapper.get('[aria-label="Restore legend"]').trigger("click");
    expect(names()).toEqual(expandedOrder);
    expect(wrapper.get('[aria-label="Focus layer a"]').attributes("aria-pressed")).toBe("true");
    expect(wrapper.findAll(".legend-color")).toHaveLength(3);
    await wrapper.get('[aria-label="Hide legend"]').trigger("click");
    expect(wrapper.get("#legend").isVisible()).toBe(false);
    await wrapper.get("#ctl-legend").setValue(true);
    expect(wrapper.get("#legend").isVisible()).toBe(true);
  });

  it("removes a selected layer from the expanded legend, chart, and overview", async () => {
    const { wrapper, pending } = setup();
    pending[0].resolve(ok("category,time,value\na,t1,1\na,t2,2\nb,t1,2\nb,t2,3"));
    await flushPromises();
    const removeA = '[aria-label="Remove layer a"]';
    const overviewPaths = () => wrapper.findAll(".braided-stream-overview > path");
    const remainingColor = wrapper.get('#chart [data-id="b"]').attributes("fill");
    expect(wrapper.find(removeA).exists()).toBe(false);
    await wrapper.get('[aria-label="Focus layer a"]').trigger("click");
    await wrapper.get('[aria-label="Minimize legend"]').trigger("click");
    expect(wrapper.find(removeA).exists()).toBe(false);
    await wrapper.get('[aria-label="Restore legend"]').trigger("click");
    await wrapper.get("#ctl-legend-sort").setValue("category");
    await flushPromises();
    await wrapper.get(removeA).trigger("click");
    await flushPromises();
    expect(wrapper.get(".legend-count").text()).toBe("1");
    expect(wrapper.find('[aria-label="Focus layer a"]').exists()).toBe(false);
    expect(wrapper.get('[aria-label="Focus layer b"]').attributes("aria-pressed")).toBe("false");
    expect(wrapper.find('#chart [data-id="a"]').exists()).toBe(false);
    expect(wrapper.get('#chart [data-id="b"]').attributes("fill")).toBe(remainingColor);
    expect(overviewPaths().map(path => path.attributes("fill"))).toEqual([remainingColor]);

    await wrapper.get('[aria-label="Focus layer b"]').trigger("click");
    await wrapper.get('[aria-label="Remove layer b"]').trigger("click");
    await flushPromises();
    expect(wrapper.get(".legend-count").text()).toBe("0");
    expect(wrapper.get(".legend-empty").text()).toBe("No layers to display");
    expect(wrapper.find(".braided-stream-surface, .braided-stream-overview").exists()).toBe(false);
  });

  it("switches envelope and branching through analysis options", async () => {
    const { wrapper, pending } = setup();
    pending[0].resolve(ok("category,time,value\na,t1,1\na,t2,2\nb,t1,2\nb,t2,3"));
    await flushPromises();
    expect((wrapper.get("#ctl-envelope").element as HTMLInputElement).checked).toBe(true);
    expect((wrapper.get("#ctl-branching").element as HTMLInputElement).checked).toBe(true);
    expect(wrapper.find("#btn-collapse").exists()).toBe(false);
    expect(wrapper.find("#ctl-density-gradient").exists()).toBe(false);
    const count = runAnalysis.mock.calls.length;
    await wrapper.get("#ctl-branching").setValue(false);
    await flushPromises();
    expect(wrapper.findAll(".streamgraph")).toHaveLength(2);
    for (const id of ["time-cell", "branch-stroke"]) {
      expect(wrapper.get(`#ctl-${id}`).attributes("disabled")).toBeDefined();
    }
    expect(wrapper.find(".density-bands").exists()).toBe(false);
    expect(runAnalysis.mock.calls).toHaveLength(count + 1);
    expect(runAnalysis.mock.lastCall?.[0].options.branching).toBe(false);
    await wrapper.get("#ctl-envelope").setValue(false);
    await flushPromises();
    expect(runAnalysis.mock.lastCall?.[0].options.envelope).toBe(false);
    await wrapper.get("#ctl-branching").setValue(true);
    await flushPromises();
    expect(wrapper.findAll(".branch")).toHaveLength(2);
    expect(runAnalysis.mock.lastCall?.[0].options).toMatchObject({ envelope: false, branching: true });
    expect(wrapper.find(".density-bands").exists()).toBe(false);
  });
});

function ok(text: string) { return { ok: true, status: 200, text: async () => text }; }
function tcmText(): string {
  const visits = JSON.stringify([
    { date: "2022-01-01", categories: { A: 1 } },
    { date: "2022-01-02", categories: { A: 2 } },
  ]).replaceAll('"', '""');
  return `patient_id,weight,prescriptions_json,categorized_prescriptions_json\np,1,"[]","${visits}"`;
}
