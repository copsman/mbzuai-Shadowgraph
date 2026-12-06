import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Metrics } from "./regression";
import { BEATS_NOTE, targetRows, targetsMarkdown, type Thresholds } from "./targets";

const ROOT = path.resolve(__dirname, "../..");
const json = <T>(rel: string) => JSON.parse(readFileSync(path.join(ROOT, rel), "utf8")) as T;

describe("targetRows", () => {
  const thresholds: Thresholds = {
    $comment: "skipped",
    "a.rate": { min: 0.8, source: "proposal" },
    "b.ms": { max: 500, source: "proposal" },
    "c.beats_baseline": { equals: true, source: "post-hoc v1.2" },
    "d.pending": { min: 0.5, source: "proposal" },
  };

  it("judges min, max and equals rules, and marks unmeasured metrics pending", () => {
    const rows = targetRows(thresholds, { "a.rate": 0.79, "b.ms": 4, "c.beats_baseline": true });
    expect(rows.map((r) => [r.metric, r.target, r.met])).toEqual([
      ["a.rate", ">= 0.8", false],
      ["b.ms", "<= 500", true],
      ["c.beats_baseline", "= true", true],
      ["d.pending", ">= 0.5", null],
    ]);
    expect(rows[3]!.value).toBeNull();
  });

  it("writes the table with the note on what beats_baseline means", () => {
    const md = targetsMarkdown(targetRows(thresholds, { "a.rate": 0.9 }));
    expect(md).toContain("| a.rate | 0.9 | >= 0.8 | proposal | yes |");
    expect(md).toContain("| d.pending | — | >= 0.5 | proposal | pending |");
    expect(md.trimEnd().endsWith(BEATS_NOTE)).toBe(true);
  });
});

describe("committed results (regression: targets.json once showed a stale coverage value)", () => {
  it("eval/results/targets.json and targets.md match the committed metrics.json and thresholds", () => {
    const rows = targetRows(
      json<Thresholds>("eval/thresholds.json"),
      json<Metrics>("eval/results/metrics.json"),
    );
    expect(json("eval/results/targets.json")).toEqual(rows);
    expect(readFileSync(path.join(ROOT, "eval/results/targets.md"), "utf8")).toBe(
      targetsMarkdown(rows),
    );
  });
});
