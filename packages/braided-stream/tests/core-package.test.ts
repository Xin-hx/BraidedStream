import { describe, expect, it } from "vitest";
import { preparePipeline, runPipeline } from "braided-stream/core";

describe("DOM-free core", () => {
  it("imports and computes without browser globals", () => {
    expect(typeof document).toBe("undefined");
    expect(typeof window).toBe("undefined");
    const result = runPipeline({ times: ["t1"], layers: [{ id: "a", measures: [{ components: [{ kind: "atom", value: 3, mass: 1 }] }] }] });
    expect(result.layoutOrder).toEqual(["a"]);
    expect(result.base.yTop[0][0] - result.base.yBottom[0][0]).toBe(3);
  });

  it("skips TPID and defaults to input order, even after a TPID run on the same snapshot", () => {
    const pipeline = preparePipeline({
      times: ["t1"],
      layers: ["c", "b", "a"].map(id => ({
        id, measures: [{ components: [{ kind: "atom", value: 3, mass: 1 }] }],
      })),
    });
    const original = pipeline.run({ computeTpid: false });
    expect(original.layoutOrder).toEqual(["c", "b", "a"]);
    expect(original.pid).toMatchObject({ defined: false, ranking: [], depth: {} });
    const ranked = pipeline.run();
    expect(ranked.pid.defined).toBe(true);
    expect(ranked.layoutOrder).toEqual(ranked.pid.order);
    expect(ranked.layoutOrder).not.toEqual(original.layoutOrder);
    expect(pipeline.run({ computeTpid: false, layoutOrder: ["a", "b", "c"] }).layoutOrder)
      .toEqual(["a", "b", "c"]);
    expect(pipeline.run({ computeTpid: false }).pid).toEqual(original.pid);
  });
});
