import { describe, expect, it } from "vitest";
import { ask, nl2sqlPromptVersion, systemPrompt } from "../src/nl2sql/pipeline";
import { FEW_SHOT, FEW_SHOT_HELDOUT } from "../src/nl2sql/schemaCard";
import { explainEdge } from "../src/explain/explain";

/** Test doubles: a scripted LLM, a scripted Jev screen and an in-memory executor. */
function fakeLlm(script: Record<string, unknown[]>) {
  const calls: string[] = [];
  return {
    calls,
    model: "fake-gpt",
    async complete<T>(args: { task: string }) {
      calls.push(args.task);
      const next = script[args.task]!.shift();
      return { value: next as T, hit: false, latencyMs: 1 };
    },
  };
}
const jevAllow = { screenQuestion: async () => ({ allow: true, reason: null, scores: {} }) };
const jevBlock = {
  screenQuestion: async () => ({ allow: false, reason: "asks_to_modify", scores: {} }),
};

describe("ask pipeline layers", () => {
  it("answers with SQL, rows and a grounded summary", async () => {
    const llm = fakeLlm({
      nl2sql: [{ sql: "SELECT file_name FROM v_files", rationale: "r", refuse: false }],
      summary: [{ summary: "Found 2 files, including 000001.pdf." }],
    });
    const r = await ask("which files?", {
      jev: jevAllow as never,
      llm: llm as never,
      execute: async () => [{ file_name: "000001.pdf" }, { file_name: "000002.pdf" }],
    });
    expect(r).toMatchObject({
      outcome: "answered",
      row_count: 2,
      summary_grounded: true,
      executed_sql: "SELECT file_name FROM v_files\nLIMIT 200",
    });
  });
  it("layer a: the screen refuses before any SQL is generated", async () => {
    const llm = fakeLlm({});
    const r = await ask("delete everything", {
      jev: jevBlock as never,
      llm: llm as never,
      execute: async () => [],
    });
    expect(r).toMatchObject({ outcome: "refused", blocked_layer: "screen" });
    expect(llm.calls).toEqual([]);
  });
  it("layer b: the model may refuse", async () => {
    const llm = fakeLlm({ nl2sql: [{ sql: "", rationale: "not about data", refuse: true }] });
    expect(
      (await ask("weather?", { jev: null, llm: llm as never, execute: async () => [] }))
        .blocked_layer,
    ).toBe("model");
  });
  it("layer c: the validator blocks unsafe SQL even if the screen and model let it through", async () => {
    const llm = fakeLlm({
      nl2sql: [{ sql: "SELECT * FROM pg_shadow", rationale: "", refuse: false }],
    });
    let executed = false;
    const r = await ask("q", {
      jev: jevAllow as never,
      llm: llm as never,
      execute: async () => ((executed = true), []),
    });
    expect(r).toMatchObject({ outcome: "blocked", blocked_layer: "validator" });
    expect(executed).toBe(false);
  });
  it("layer d: database permission errors are reported as blocked, not retried", async () => {
    const llm = fakeLlm({
      nl2sql: [{ sql: "SELECT * FROM v_files", rationale: "", refuse: false }],
    });
    const r = await ask("q", {
      jev: null,
      llm: llm as never,
      execute: async () =>
        Promise.reject(new Error("cannot execute UPDATE in a read-only transaction")),
    });
    expect(r).toMatchObject({ outcome: "blocked", blocked_layer: "database", attempts: 1 });
  });
  it("repairs once after a database error", async () => {
    const llm = fakeLlm({
      nl2sql: [
        { sql: "SELECT nope FROM v_files", rationale: "", refuse: false },
        { sql: "SELECT file_name FROM v_files", rationale: "", refuse: false },
      ],
      summary: [{ summary: "Found 1 file." }],
    });
    let n = 0;
    const r = await ask("q", {
      jev: null,
      llm: llm as never,
      execute: async () =>
        ++n === 1
          ? Promise.reject(new Error('column "nope" does not exist'))
          : [{ file_name: "a" }],
    });
    expect(r).toMatchObject({ outcome: "answered", attempts: 2, row_count: 1 });
  });
  it("layer e: an ungrounded summary is replaced by a deterministic one", async () => {
    const llm = fakeLlm({
      nl2sql: [{ sql: "SELECT file_name FROM v_files", rationale: "", refuse: false }],
      summary: [{ summary: "Mary Jones wrote 99 files." }],
    });
    const r = await ask("q", {
      jev: null,
      llm: llm as never,
      execute: async () => [{ file_name: "a" }],
    });
    expect(r.summary_grounded).toBe(false);
    expect(r.summary).toBe("Found 1 matching record.");
  });
});

describe("few-shot example sets", () => {
  it("keeps the prompt tags the default examples were recorded with", () => {
    expect(nl2sqlPromptVersion({ fewShot: true, examples: "default" })).toBe("nl2sql-v1-fs");
    expect(nl2sqlPromptVersion({ fewShot: false, examples: "default" })).toBe("nl2sql-v1-zs");
    expect(nl2sqlPromptVersion({ fewShot: false, examples: "heldout" })).toBe("nl2sql-v1-zs");
    expect(nl2sqlPromptVersion({ fewShot: true, examples: "heldout" })).toBe("nl2sql-v1-fsh");
  });
  it("shows only the chosen examples", () => {
    const has = (p: string, set: { q: string }[]) => set.every((e) => p.includes(e.q));
    const none = (p: string, set: { q: string }[]) => set.every((e) => !p.includes(e.q));
    const def = systemPrompt({ fewShot: true, examples: "default" });
    const held = systemPrompt({ fewShot: true, examples: "heldout" });
    const zero = systemPrompt({ fewShot: false, examples: "heldout" });
    expect(has(def, FEW_SHOT) && none(def, FEW_SHOT_HELDOUT)).toBe(true);
    expect(has(held, FEW_SHOT_HELDOUT) && none(held, FEW_SHOT)).toBe(true);
    expect(none(zero, FEW_SHOT) && none(zero, FEW_SHOT_HELDOUT)).toBe(true);
    expect(FEW_SHOT_HELDOUT).toHaveLength(FEW_SHOT.length);
  });
  it("ask uses the held-out examples only when asked, and production keeps the default", async () => {
    const seen: { promptVersion: string; system: string }[] = [];
    const llm = {
      model: "fake-gpt",
      async complete<T>(args: { task: string; promptVersion: string; system: string }) {
        seen.push(args);
        return {
          value: { sql: "SELECT 1 AS n", rationale: "", refuse: false } as T,
          hit: false,
          latencyMs: 1,
        };
      },
    };
    const deps = { jev: null, llm: llm as never, execute: async () => [{ n: 1 }] };
    await ask("q", deps, { examples: "heldout", summarize: false });
    await ask("q", deps, { summarize: false });
    expect(seen.map((s) => s.promptVersion)).toEqual(["nl2sql-v1-fsh", "nl2sql-v1-fs"]);
    expect(seen[0]!.system).toContain(FEW_SHOT_HELDOUT[0]!.q);
    expect(seen[1]!.system).toContain(FEW_SHOT[0]!.q);
  });
});

describe("explainEdge", () => {
  const edge = {
    rule: "authored_by",
    evidence: { fields: [{ field: "author", value: "Smith, John" }] },
    source_label: "000001.pdf",
    target_label: "John Smith",
  };
  it("uses the LLM sentence when grounded, the template otherwise", async () => {
    const ok = await explainEdge(
      edge,
      fakeLlm({ explain: [{ sentence: "000001.pdf names Smith, John as its author." }] }) as never,
    );
    expect(ok).toMatchObject({ grounded: true, source: "fake-gpt" });
    const bad = await explainEdge(
      edge,
      fakeLlm({ explain: [{ sentence: "Written by Mary Jones in 1999." }] }) as never,
    );
    expect(bad).toMatchObject({ grounded: false, source: "template-fallback" });
    expect((await explainEdge(edge, null)).source).toBe("template");
  });
});
