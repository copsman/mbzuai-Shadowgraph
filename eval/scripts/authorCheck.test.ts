import { describe, expect, it } from "vitest";
import { mergeGold, summarizeCheck, type LabelRow } from "./authorCheck";

const rows = (pairs: [string, string][]): LabelRow[] =>
  pairs.map(([item_id, label]) => ({ item_id, label }));
// four items: L1-L3 agreed, L4 a disagreement
const A = rows([
  ["L1", "valid"],
  ["L2", "valid"],
  ["L3", "invalid"],
  ["L4", "valid"],
]);
const B = rows([
  ["L1", "valid"],
  ["L2", "valid"],
  ["L3", "invalid"],
  ["L4", "invalid"],
]);

describe("mergeGold", () => {
  it("is the AI consensus without a check, leaving disagreements out", () => {
    const g = mergeGold(A, B, null);
    expect(g.source).toBe("provisional-ai-consensus");
    expect([...g.labels]).toEqual([
      ["L1", "valid"],
      ["L2", "valid"],
      ["L3", "invalid"],
    ]);
    expect(g.excluded).toBe(1);
    expect(g.checked).toBe(0);
  });

  it("lets the author's label override the consensus and brings decided disagreements back", () => {
    const g = mergeGold(
      A,
      B,
      rows([
        ["L2", "invalid"],
        ["L4", "invalid"],
      ]),
    );
    expect(g.source).toBe("ai-consensus-author-checked");
    expect(g.labels.get("L2")).toBe("invalid"); // the author disagreed with both AI annotators
    expect(g.labels.get("L4")).toBe("invalid"); // decided disagreement
    expect(g.labels.get("L1")).toBe("valid"); // unchecked, consensus
    expect(g.labels.size).toBe(4);
    expect(g.excluded).toBe(0);
    expect(g.checked).toBe(2);
  });

  it("keeps undecided disagreements excluded and an empty check counts as no check", () => {
    const g = mergeGold(A, B, rows([["L1", "valid"]]));
    expect(g.excluded).toBe(1);
    expect(g.labels.has("L4")).toBe(false);
    expect(mergeGold(A, B, []).source).toBe("provisional-ai-consensus");
  });
});

describe("summarizeCheck", () => {
  it("measures agreement on the agreed sample and how disagreements were decided", () => {
    const s = summarizeCheck(
      A,
      B,
      rows([
        ["L1", "valid"],
        ["L2", "invalid"],
        ["L3", "invalid"],
        ["L4", "invalid"],
      ]),
    );
    expect(s.agreed).toMatchObject({ n: 3, author_agrees: 2 });
    expect(s.agreed.rate).toBeCloseTo(2 / 3);
    expect(s.agreed.lo).toBeLessThan(s.agreed.rate);
    expect(s.agreed.hi).toBeGreaterThan(s.agreed.rate);
    expect(s.changed).toEqual([{ item_id: "L2", ai: "valid", author: "invalid" }]);
    expect(s.disagreements).toEqual({
      n: 1,
      decided: 1,
      matched_a: 0,
      matched_b: 1,
      matched_neither: 0,
    });
  });

  it("counts a decision that matches neither annotator, and rejects unknown items", () => {
    const A3 = rows([["P1", "same"]]);
    const B3 = rows([["P1", "different"]]);
    expect(
      summarizeCheck(A3, B3, rows([["P1", "not_a_person"]])).disagreements.matched_neither,
    ).toBe(1);
    expect(() => summarizeCheck(A, B, rows([["X9", "valid"]]))).toThrow(/X9/);
  });
});
