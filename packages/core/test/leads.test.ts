import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { LEAD_WEIGHTS, rankLeads } from "../src/leads";

const c = (key: string, links: number, evidence = 1) => ({
  key,
  label: key,
  links,
  evidence: Array.from({ length: evidence }, (_, i) => `e${i}`),
});

describe("rankLeads", () => {
  it("without model judgments ranks by connectedness and evidence only", () => {
    const r = rankLeads([c("a", 1), c("b", 4, 3), c("c", 2)]);
    expect(r.map((x) => x.key)).toEqual(["b", "c", "a"]);
    expect(r[0]!.parts.judgment).toBeNull();
    expect(r[0]!.score).toBeCloseTo(0.625 + 0.375 * 0.6, 3);
  });
  it("a strong judgment can lift a less connected person", () => {
    const r = rankLeads(
      [c("hub", 10, 5), c("author", 2, 2)],
      new Map([
        ["hub", 0.1],
        ["author", 0.95],
      ]),
    );
    expect(r.map((x) => x.key)).toEqual(["author", "hub"]);
    expect(r[0]!.parts).toEqual({ judgment: 0.95, connectedness: 0.2, evidence: 0.4 });
  });
  it("weights sum to one and scores stay in [0, 1] (property)", () => {
    expect(LEAD_WEIGHTS.judgment + LEAD_WEIGHTS.connectedness + LEAD_WEIGHTS.evidence).toBeCloseTo(
      1,
    );
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            links: fc.nat(50),
            ev: fc.nat(8),
            j: fc.option(fc.double({ min: -1, max: 2, noNaN: true })),
          }),
          { minLength: 1, maxLength: 12 },
        ),
        (rows) => {
          const cands = rows.map((r, i) => c(`k${i}`, r.links, r.ev));
          const judg = new Map(
            rows.flatMap((r, i) => (r.j === null ? [] : [[`k${i}`, r.j] as [string, number]])),
          );
          const out = rankLeads(cands, judg);
          for (const x of out) {
            expect(x.score).toBeGreaterThanOrEqual(0);
            expect(x.score).toBeLessThanOrEqual(1);
          }
          for (let i = 1; i < out.length; i++)
            expect(out[i - 1]!.score).toBeGreaterThanOrEqual(out[i]!.score);
        },
      ),
    );
  });
  it("more evidence never lowers a candidate's score (property)", () => {
    fc.assert(
      fc.property(
        fc.nat(20),
        fc.nat(6),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (links, ev, j) => {
          const base = rankLeads([c("x", links, ev), c("y", 20, 1)], new Map([["x", j]])).find(
            (r) => r.key === "x",
          )!;
          const more = rankLeads([c("x", links, ev + 1), c("y", 20, 1)], new Map([["x", j]])).find(
            (r) => r.key === "x",
          )!;
          expect(more.score).toBeGreaterThanOrEqual(base.score);
        },
      ),
    );
  });
});
