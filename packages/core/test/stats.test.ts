import { describe, expect, it } from "vitest";
import {
  accuracy,
  cohenKappa,
  confusion,
  expectedCalibrationError,
  macroF1,
  mcnemarExact,
  percentile,
  susScore,
  wilson,
} from "../src/stats";
import { mulberry32, shuffle, stratifiedSample } from "../src/random";

describe("stats", () => {
  it("wilson interval matches reference values", () => {
    const w = wilson(80, 100);
    expect(w.p).toBe(0.8);
    expect(w.lo).toBeCloseTo(0.7112, 3);
    expect(w.hi).toBeCloseTo(0.8666, 3);
    expect(wilson(0, 0)).toEqual({ p: 0, lo: 0, hi: 0 });
  });
  it("exact McNemar", () => {
    expect(mcnemarExact(0, 0)).toBe(1);
    expect(mcnemarExact(10, 0)).toBeCloseTo(0.00195, 4);
    expect(mcnemarExact(5, 5)).toBe(1);
  });
  it("accuracy, confusion and macro-F1", () => {
    const g = ["a", "a", "b", "b"] as const;
    const p = ["a", "b", "b", "b"] as const;
    expect(accuracy([...g], [...p])).toBe(0.75);
    expect(confusion([...g], [...p], ["a", "b"])).toEqual([
      [1, 1],
      [0, 2],
    ]);
    expect(macroF1([...g], [...p], ["a", "b"])).toBeCloseTo((2 / 3 + 0.8) / 2, 6);
    expect(() => accuracy([1], [])).toThrow();
  });
  it("Cohen's kappa", () => {
    expect(cohenKappa(["y", "y", "n", "n"], ["y", "y", "n", "n"])).toBe(1);
    expect(cohenKappa(["y", "n", "y", "n"], ["y", "y", "n", "n"])).toBeCloseTo(0, 6);
  });
  it("ECE is 0 for perfectly calibrated bins", () => {
    const r = expectedCalibrationError([1, 1, 0.5, 0.5], [true, true, true, false]);
    expect(r.ece).toBeCloseTo(0, 6);
    expect(r.bins).toHaveLength(10);
  });
  it("percentile and SUS", () => {
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(percentile([10, 20], 0.95)).toBeCloseTo(19.5);
    expect(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1])).toBe(100);
    expect(susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3])).toBe(50);
    expect(() => susScore([1, 2])).toThrow();
  });
});

describe("seeded sampling", () => {
  it("is deterministic per seed", () => {
    expect(shuffle([1, 2, 3, 4, 5], mulberry32(7))).toEqual(
      shuffle([1, 2, 3, 4, 5], mulberry32(7)),
    );
    const items = Array.from({ length: 100 }, (_, i) => ({ i, k: i % 3 === 0 ? "a" : "b" }));
    const s1 = stratifiedSample(items, (x) => x.k, 30, 42);
    expect(s1).toEqual(stratifiedSample(items, (x) => x.k, 30, 42));
    expect(s1).toHaveLength(30);
    expect(new Set(s1.map((x) => x.i)).size).toBe(30);
    expect(s1.filter((x) => x.k === "a").length).toBeGreaterThan(5);
  });
});

import { ORDERS, STUDY_TASKS, scoreAnswer } from "../src/study";
describe("study tasks", () => {
  it("are balanced and scored by file names", () => {
    expect(STUDY_TASKS.filter((t) => t.set === "A")).toHaveLength(3);
    expect(ORDERS.flat().filter((o) => o.condition === "shadowgraph")).toHaveLength(4);
    expect(scoreAnswer("006785.pdf", ["006785.pdf"]).correct).toBe(true);
    expect(
      scoreAnswer("006024.ppt and 007638.ppt", [
        "006024.ppt",
        "007638.ppt",
        "007657.ppt",
        "015754.ppt",
      ]),
    ).toMatchObject({ precision: 1, recall: 0.5, correct: false });
    expect(scoreAnswer("none", ["x.pdf"]).f1).toBe(0);
  });
});
