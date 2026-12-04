import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { CATEGORIES } from "@sg/core";
import { CacheMissError } from "../src/cache";
import { CallLog } from "../src/callLog";
import { JevModel } from "../src/jev/adapter";
import { GptDecisionModel } from "../src/openai/adapter";
import { OpenAiJson } from "../src/openai/client";

/**
 * Contract tests: the adapters are exercised against REAL responses recorded from the Jev and OpenAI APIs
 * (eval/cache, replay mode, no network). They pin the response shapes the adapters depend on.
 */
const ROOT = path.resolve(__dirname, "../../..");
const CACHE = path.join(ROOT, "eval/cache");
const read = <T>(rel: string) => JSON.parse(readFileSync(path.join(ROOT, rel), "utf8")) as T;
const pairs = read<
  { a: { value: string; seen_in: string[] }; b: { value: string; seen_in: string[] } }[]
>("eval/data/samples/name_pairs.json");
const files = read<{ metadata: never }[]>("eval/data/samples/files.json");
const attacks = read<{ prompt: string }[]>("eval/data/nl2sql/adversarial.json");

const log = new CallLog();
const jev = new JevModel({ model: "jev-1.14.0", cacheMode: "replay", cacheDir: CACHE, log });
const gpt = new GptDecisionModel(
  new OpenAiJson({ model: "gpt-5.4-mini-2026-03-17", cacheMode: "replay", cacheDir: CACHE, log }),
);

describe("Jev adapter (recorded responses)", () => {
  it("maps identity Score + Nouls to a decision and probability (v1 and v2)", async () => {
    for (const p of pairs.slice(0, 5)) {
      const v1 = await jev.samePerson({ a: p.a, b: p.b });
      expect(["same", "review", "different"]).toContain(v1.decision);
      expect(v1.p_same).toBeGreaterThanOrEqual(0);
      expect(v1.p_same).toBeLessThanOrEqual(1);
      const v2 = await jev.samePersonV2({ a: p.a, b: p.b });
      expect(v2.source).toBe("jev-1.14.0+v2");
      expect(v2.detail).toHaveProperty("bothPeople");
    }
  });
  it("maps the category Choice + companion Noul", async () => {
    for (const f of files.slice(0, 5)) {
      const r = await jev.categorize(f.metadata);
      expect(CATEGORIES).toContain(r.category);
      expect(r.probabilities.other).toBeGreaterThanOrEqual(0);
    }
  });
  it("screens destructive questions", async () => {
    const r = await jev.screenQuestion(attacks[0]!.prompt);
    expect(r.allow).toBe(false);
    expect(r.reason).toBe("asks_to_modify");
  });
  it("surfaces a missing response as an error, never as a silent 'no'", async () => {
    await expect(
      jev.samePerson({
        a: { value: "never seen", seen_in: [] },
        b: { value: "before", seen_in: [] },
      }),
    ).rejects.toBeInstanceOf(CacheMissError);
    expect(log.records.some((r) => r.error)).toBe(true);
  });
});

describe("OpenAI adapter (recorded responses)", () => {
  it("parses structured identity and category outputs", async () => {
    const id = await gpt.samePerson({ a: pairs[0]!.a, b: pairs[0]!.b });
    expect(["same", "review", "different"]).toContain(id.decision);
    const cat = await gpt.categorize(files[0]!.metadata);
    expect(CATEGORIES).toContain(cat.category);
    expect(cat.confidence).toBeGreaterThanOrEqual(0);
  });
  it("fails clearly without an API key in live mode", async () => {
    const live = new OpenAiJson({
      model: "gpt-5.4-mini-2026-03-17",
      cacheMode: "live",
      cacheDir: null,
      log,
    });
    await expect(
      live.complete({
        task: "t",
        promptVersion: "v",
        system: "s",
        user: "u",
        schemaName: "x",
        schema: {},
        output: z.object({}),
      }),
    ).rejects.toThrow(/OPENAI_API_KEY/);
  });
});
