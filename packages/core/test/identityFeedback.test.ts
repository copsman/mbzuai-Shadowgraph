import { describe, expect, it } from "vitest";
import { constrainedClusters } from "../src/unionFind";
import { constraintsWithFeedback } from "../src/identityFeedback";

describe("identity feedback (human in the loop)", () => {
  const model = [
    { a: 1, b: 2, decision: "review" as const, p_same: 0.5 },
    { a: 2, b: 3, decision: "same" as const, p_same: 0.9 },
    { a: 4, b: 5, decision: "same" as const, p_same: 0.8 },
  ];
  it("keeps model decisions when nobody reviewed", () => {
    const c = constraintsWithFeedback(model, []);
    expect(c.mustLink.map((m) => [m.a, m.b])).toEqual([
      [2, 3],
      [4, 5],
    ]);
    expect(c.cannotLink).toEqual([]);
    expect(c.overridden).toBe(0);
  });
  it("a person's verdict overrides the model for that pair, in either order", () => {
    const c = constraintsWithFeedback(model, [
      { a: 2, b: 1, verdict: "same" },
      { a: 5, b: 4, verdict: "different" },
    ]);
    expect(c.mustLink).toContainEqual({ a: 1, b: 2, score: 1.01 });
    expect(c.cannotLink).toEqual([{ a: 4, b: 5 }]);
    expect(c.overridden).toBe(2);
    const { groups } = constrainedClusters([1, 2, 3, 4, 5], c.mustLink, c.cannotLink);
    const sets = [...groups.values()].map((g) => [...g].sort().join(",")).sort();
    expect(sets).toEqual(["1,2,3", "4", "5"]);
  });
  it("adds verdicts for pairs the model never saw", () => {
    const c = constraintsWithFeedback(model, [
      { a: 7, b: 8, verdict: "same" },
      { a: 1, b: 9, verdict: "different" },
    ]);
    expect(c.mustLink).toContainEqual({ a: 7, b: 8, score: 1.01 });
    expect(c.cannotLink).toContainEqual({ a: 1, b: 9 });
  });
});
