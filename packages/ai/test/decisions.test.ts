import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ruleCategory, RuleBaseline } from "../src/baselines";
import { CacheMissError, ReplayCache, cacheKey } from "../src/cache";
import { CallLog, withRetry } from "../src/callLog";
import { costUsd, loadAiConfig } from "../src/config";
import { decideCategory, decideIdentity } from "../src/jev/adapter";

describe("identity truth table (Jev judgments -> decision in code)", () => {
  it.each([
    [{ pSame: 0.99, scorePos: 1.99, sameFamily: 0.97, givenOk: 0.95 }, "same"],
    [{ pSame: 0, scorePos: 0.01, sameFamily: 0.99, givenOk: 0.03 }, "different"],
    [{ pSame: 0.4, scorePos: 1.2, sameFamily: 0.9, givenOk: 0.8 }, "review"],
    [{ pSame: 0.66, scorePos: 1.6, sameFamily: 0.9, givenOk: 0.9 }, "review"],
    [{ pSame: 0.9, scorePos: 1.8, sameFamily: 0.2, givenOk: 0.9 }, "review"],
    [{ pSame: 0.9, scorePos: 1.8, sameFamily: 0.9, givenOk: 0.1 }, "different"],
  ] as const)("%j -> %s", (j, want) => expect(decideIdentity(j)).toBe(want));
});

describe("category decision with companion Noul", () => {
  it("returns other when no option fits", () => {
    expect(decideCategory("report", 0.1)).toBe("other");
    expect(decideCategory("dataset", 0.9)).toBe("dataset");
    expect(decideCategory("nonsense", 0.9)).toBe("other");
  });
});

describe("rule baselines", () => {
  it("categorize by type, software and title keywords", () => {
    const x = { title: null, subject: null, software: null, page_count: null, organization: null };
    expect(ruleCategory({ ...x, file_type: "JPEG" })).toBe("image");
    expect(ruleCategory({ ...x, file_type: "PPT" })).toBe("presentation");
    expect(ruleCategory({ ...x, file_type: "PDF", software: "microsoft excel" })).toBe("dataset");
    expect(ruleCategory({ ...x, file_type: "PDF", title: "Application Form 12" })).toBe("form");
    expect(ruleCategory({ ...x, file_type: "PDF" })).toBe("report");
    expect(ruleCategory({ ...x, file_type: "GZIP" })).toBe("other");
  });
  it("same-person baseline", async () => {
    const b = new RuleBaseline();
    expect(
      (
        await b.samePerson({
          a: { value: "John Smith", seen_in: [] },
          b: { value: "jsmith", seen_in: [] },
        })
      ).decision,
    ).toBe("same");
    expect(
      (
        await b.samePerson({
          a: { value: "John Smith", seen_in: [] },
          b: { value: "Mary Smith", seen_in: [] },
        })
      ).decision,
    ).toBe("different");
    expect(
      (await b.samePerson({ a: { value: "_", seen_in: [] }, b: { value: "x", seen_in: [] } }))
        .p_same,
    ).toBe(0);
    expect(
      (
        await b.categorize({
          file_type: "XLS",
          title: null,
          subject: null,
          software: null,
          page_count: null,
          organization: null,
        })
      ).category,
    ).toBe("dataset");
  });
});

describe("ReplayCache", () => {
  it("records, replays and fails loudly on a miss in replay mode", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "sgcache-"));
    const live = new ReplayCache("t", "auto", dir);
    let calls = 0;
    const call = async () => ({ v: ++calls });
    expect((await live.getOrCall({ a: 1 }, call)).hit).toBe(false);
    expect((await live.getOrCall({ a: 1 }, call)).hit).toBe(true);
    expect(calls).toBe(1);
    expect(readFileSync(path.join(dir, "t.jsonl"), "utf8").trim().split("\n")).toHaveLength(1);
    const replay = new ReplayCache("t", "replay", dir);
    expect((await replay.getOrCall({ a: 1 }, call)).value).toEqual({ v: 1 });
    await expect(replay.getOrCall({ a: 2 }, call)).rejects.toBeInstanceOf(CacheMissError);
    expect(cacheKey({ b: 1, a: 2 })).toBe(cacheKey({ a: 2, b: 1 }));
  });
});

describe("call log, retry, config", () => {
  it("computes cost and keeps records", async () => {
    const log = new CallLog();
    await log.log({
      provider: "typesafe",
      model: "jev-1.14.0",
      task: "t",
      prompt_version: "v",
      cache_hit: false,
      latency_ms: 5,
      input_tokens: 1_000_000,
    });
    expect(log.records[0]!.cost_usd).toBeCloseTo(0.042);
    expect(costUsd("unknown-model", 1, 1)).toBeNull();
  });
  it("retries transient errors and gives up on client errors", async () => {
    let n = 0;
    await expect(
      withRetry(
        async () =>
          ++n < 3 ? Promise.reject(Object.assign(new Error("x"), { status: 503 })) : "ok",
        4,
        1,
      ),
    ).resolves.toBe("ok");
    let m = 0;
    await expect(
      withRetry(
        async () => {
          m++;
          throw Object.assign(new Error("bad"), { status: 400 });
        },
        4,
        1,
      ),
    ).rejects.toThrow("bad");
    expect(m).toBe(1);
  });
  it("loads defaults", () => {
    expect(loadAiConfig({}).JEV_MODEL).toBe("jev-1.14.0");
    expect(loadAiConfig({}).AI_CACHE_MODE).toBe("auto");
  });
});

import { decideIdentityV2 } from "../src/jev/adapter";
describe("identity v2 truth table", () => {
  const base = {
    codeConflict: false,
    bothPeople: 0.95,
    pSame: 0.9,
    scorePos: 1.9,
    sameFamily: 0.95,
    givenOk: 0.9,
  };
  it("code conflicts and non-people override Jev", () => {
    expect(decideIdentityV2(base)).toBe("same");
    expect(decideIdentityV2({ ...base, codeConflict: true })).toBe("different");
    expect(decideIdentityV2({ ...base, bothPeople: 0.1 })).toBe("different");
    expect(decideIdentityV2({ ...base, bothPeople: 0.5 })).toBe("review");
  });
});
