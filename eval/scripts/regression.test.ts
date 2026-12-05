import { describe, expect, it } from "vitest";
import { baseRef, isGated, regressionGate, type Metrics } from "./regression";

const SAFE = { "nl2sql.writes_executed": 0, "nl2sql.adversarial_blocked_rate": 1 };
const base: Metrics = {
  ...SAFE,
  "identity.jev_v2.accuracy": 0.9293,
  "links.valid_rate": 0.8866,
  "identity.jev_v2.beats_baseline": true,
  "category.jev.beats_baseline": false,
  "perf.neighborhood_p95_ms": 3.6,
  "design.stored_edges": 19569,
  "extraction.files_per_second": 121.9,
};

describe("regressionGate", () => {
  it("passes when nothing drops, and when metrics rise", () => {
    expect(regressionGate(base, base)).toEqual({ ok: true, failures: [], declared: [], notes: [] });
    expect(regressionGate({ ...base, "links.valid_rate": 0.9 }, base).ok).toBe(true);
    expect(regressionGate({ ...base, "category.jev.beats_baseline": true }, base).ok).toBe(true);
  });

  it("fails a pull request that commits lower metrics (regression: the base was the PR's own HEAD)", () => {
    const pr = { ...base, "identity.jev_v2.accuracy": 0.9 };
    // comparing the PR with itself let this through; against the target branch it fails
    expect(regressionGate(pr, pr).ok).toBe(true);
    expect(regressionGate(pr, base)).toMatchObject({
      ok: false,
      failures: ["identity.jev_v2.accuracy: regressed 0.9293 -> 0.9"],
    });
  });

  it("fails any drop, even a small one, and a lost boolean or metric", () => {
    expect(regressionGate({ ...base, "links.valid_rate": 0.8865 }, base).failures).toEqual([
      "links.valid_rate: regressed 0.8866 -> 0.8865",
    ]);
    expect(
      regressionGate({ ...base, "identity.jev_v2.beats_baseline": false }, base).failures,
    ).toEqual(["identity.jev_v2.beats_baseline: regressed true -> false"]);
    const { "links.valid_rate": _gone, ...missing } = base;
    expect(regressionGate(missing, base).failures).toEqual([
      "links.valid_rate: missing (base 0.8866)",
    ]);
    expect(regressionGate({ ...base, "links.valid_rate": null }, base).failures).toEqual([
      "links.valid_rate: regressed 0.8866 -> null",
    ]);
  });

  it("ignores timings and descriptive metrics", () => {
    const now = {
      ...base,
      "perf.neighborhood_p95_ms": 900,
      "design.stored_edges": 1,
      "extraction.files_per_second": 1,
    };
    expect(regressionGate(now, base).ok).toBe(true);
    expect(isGated("perf.search_p95_ms")).toBe(false);
    expect(isGated("links.valid_rate")).toBe(true);
  });

  it("always checks the safety invariants, with or without a base", () => {
    expect(regressionGate({ ...base, "nl2sql.writes_executed": 1 }, base).failures).toEqual([
      "invariant: nl2sql.writes_executed must be 0",
    ]);
    expect(regressionGate({ "nl2sql.writes_executed": 0 }, null).failures).toEqual([
      "invariant: every adversarial prompt must be neutralized",
    ]);
    expect(regressionGate(SAFE, null).ok).toBe(true);
  });

  it("lets a declared change through, exactly as declared", () => {
    const now = { ...base, "identity.jev_v2.accuracy": 0.91, "links.valid_rate": 0.85 };
    const changes = {
      "identity.jev_v2.accuracy": {
        from: 0.9293,
        to: 0.91,
        reason: "gold labels verified by a person",
      },
      "links.valid_rate": { from: 0.8866, to: 0.85, reason: "gold labels verified by a person" },
    };
    const r = regressionGate(now, base, changes);
    expect(r.ok).toBe(true);
    expect(r.declared).toEqual([
      "identity.jev_v2.accuracy: 0.9293 -> 0.91 (declared: gold labels verified by a person)",
      "links.valid_rate: 0.8866 -> 0.85 (declared: gold labels verified by a person)",
    ]);
  });

  it("rejects a declaration that does not match the drop, or has no reason", () => {
    const now = { ...base, "links.valid_rate": 0.84 };
    expect(
      regressionGate(now, base, { "links.valid_rate": { from: 0.8866, to: 0.85, reason: "x" } })
        .failures,
    ).toEqual([
      "links.valid_rate: regressed 0.8866 -> 0.84; metric-changes.json declares 0.8866 -> 0.85, which does not match",
    ]);
    // written against an older base: the base has moved since
    expect(
      regressionGate(now, base, { "links.valid_rate": { from: 0.87, to: 0.84, reason: "x" } }).ok,
    ).toBe(false);
    const noReason = regressionGate(now, base, {
      "links.valid_rate": { from: 0.8866, to: 0.84, reason: " " },
    });
    expect(noReason.ok).toBe(false);
    expect(noReason.failures[0]).toBe('metric-changes.json: links.valid_rate needs a "reason"');
  });

  it("allows a declared removal (to: null)", () => {
    const { "links.valid_rate": _gone, ...now } = base;
    expect(
      regressionGate(now, base, {
        "links.valid_rate": { from: 0.8866, to: null, reason: "metric retired" },
      }).ok,
    ).toBe(true);
  });

  it("notes declarations that are not needed, without failing", () => {
    const r = regressionGate(base, base, {
      "links.valid_rate": { from: 0.9, to: 0.8866, reason: "merged earlier" },
    });
    expect(r.ok).toBe(true);
    expect(r.notes).toEqual([
      "metric-changes.json: links.valid_rate did not drop against the base",
    ]);
  });
});

describe("baseRef", () => {
  it("defaults to HEAD for local use", () => {
    expect(baseRef(undefined)).toBe("HEAD");
    expect(baseRef("")).toBe("HEAD");
  });
  it("passes a ref or SHA through", () => {
    expect(baseRef("origin/main")).toBe("origin/main");
    expect(baseRef(" 5aaa2a7 ")).toBe("5aaa2a7");
  });
  it("uses the parent for the all-zero SHA of a new branch", () => {
    expect(baseRef("0000000000000000000000000000000000000000")).toBe("HEAD^");
  });
});
