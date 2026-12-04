import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { Questions } from "@typesafe-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { CATEGORIES } from "@sg/core";
import { CallLog } from "../src/callLog";
import { ExplanationOutput, explainEdge } from "../src/explain/explain";
import { GraphExplanationOutput, explainGraph, type GraphFacts } from "../src/graph/explain";
import { JevModel } from "../src/jev/adapter";
import {
  ANSWER_BY_QUESTION_TYPE,
  categoryAnswers,
  leadAnswers,
  nlScreenAnswers,
  samePersonAnswers,
  samePersonAnswersV2,
} from "../src/jev/answers";
import {
  categoryQuestions,
  leadQuestions,
  nlScreenQuestions,
  samePersonQuestions,
  samePersonQuestionsV2,
} from "../src/jev/questions";
import { SqlOutput, SummaryOutput, ask } from "../src/nl2sql/pipeline";
import { GptCategoryOutput, GptDecisionModel, GptSamePersonOutput } from "../src/openai/adapter";
import { OpenAiJson } from "../src/openai/client";
import { ModelOutputError, nullOnMalformed, parseModelJson, parseModelOutput } from "../src/output";
import { CaseSummaryOutput, summarizeCase } from "../src/scenarios/summary";

// The SDKs are replaced by fakes that return whatever the test puts in `api`, so the real adapters run their
// live path (call -> validate -> record) without network.
const api = vi.hoisted(() => ({ openai: "{}" as string | null, jev: {} as unknown }));
vi.mock("openai", () => ({
  default: class {
    chat = {
      completions: {
        create: async () => ({
          choices: [{ message: { content: api.openai } }],
          usage: { prompt_tokens: 3, completion_tokens: 2 },
        }),
      },
    };
  },
}));
vi.mock("@typesafe-ai/sdk", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  TypeSafeClient: class {
    async systemOne() {
      return { answers: api.jev, usage: { input_tokens: 3, output_tokens: 2 }, model: "jev-test" };
    }
  },
}));

const ROOT = path.resolve(__dirname, "../../..");
const tmp = () => mkdtempSync(path.join(tmpdir(), "sg-model-output-"));
const liveGpt = (cacheDir: string | null = null) =>
  new OpenAiJson({
    apiKey: "test-key",
    model: "gpt-test",
    cacheMode: "auto",
    cacheDir,
    log: new CallLog(),
  });
const liveJev = (cacheDir: string | null = null) =>
  new JevModel({
    apiKey: "test-key",
    model: "jev-test",
    cacheMode: "auto",
    cacheDir,
    log: new CallLog(),
  });
const noul = (p: number) => ({ type: "noul", noul: p });

describe("parseModelOutput", () => {
  const Schema = z.object({ sentence: z.string() });
  it("returns the typed value when the output matches", () => {
    expect(parseModelOutput(Schema, { sentence: "ok" }, "openai", "explain")).toEqual({
      sentence: "ok",
    });
  });
  it.each([
    ["a missing field", {}],
    ["a wrong type", { sentence: 3 }],
    ["a non-object", "ok"],
    ["null", null],
  ])("rejects %s with a typed error naming the task and the field", (_, value) => {
    const run = () => parseModelOutput(Schema, value, "openai", "explain");
    expect(run).toThrow(ModelOutputError);
    expect(run).toThrow(/openai explain: the model output does not match the expected schema/);
  });
  it("names the path of the first problems", () => {
    try {
      parseModelOutput(Schema, { sentence: 3 }, "typesafe", "category");
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ModelOutputError);
      expect((err as ModelOutputError).provider).toBe("typesafe");
      expect((err as ModelOutputError).task).toBe("category");
      expect((err as ModelOutputError).issues).toMatch(/^sentence: /);
    }
  });
  it("turns text that is not JSON into a ModelOutputError", () => {
    expect(parseModelJson('{"a":1}', "openai", "t")).toEqual({ a: 1 });
    expect(() => parseModelJson("Sure! Here is", "openai", "t")).toThrow(ModelOutputError);
  });
  it("nullOnMalformed maps only ModelOutputError to null", async () => {
    await expect(nullOnMalformed(Promise.resolve(1))).resolves.toBe(1);
    await expect(
      nullOnMalformed(Promise.reject(new ModelOutputError("openai", "t", "x"))),
    ).resolves.toBeNull();
    await expect(nullOnMalformed(Promise.reject(new Error("network")))).rejects.toThrow("network");
  });
});

describe("Jev answer schemas", () => {
  const tasks: [string, Questions, z.ZodObject][] = [
    ["same_person", samePersonQuestions, samePersonAnswers],
    ["same_person_v2", samePersonQuestionsV2, samePersonAnswersV2],
    ["category", categoryQuestions, categoryAnswers],
    ["nl_screen", nlScreenQuestions, nlScreenAnswers],
    ["lead", leadQuestions, leadAnswers],
  ];
  it.each(tasks)("%s: one answer per question, of the question's type", (_, questions, schema) => {
    expect(Object.keys(schema.shape).sort()).toEqual(Object.keys(questions).sort());
    for (const [name, q] of Object.entries(questions)) {
      expect(q.type).not.toBe("box");
      if (q.type !== "box") expect(schema.shape[name]).toBe(ANSWER_BY_QUESTION_TYPE[q.type]);
    }
  });
  it("keeps Jev's extra fields (legend, confidence)", () => {
    const relation = {
      type: "score",
      score: 1.2,
      confidence: 0.4,
      legend: { 0: "a", 1: "b" },
      probabilities: { 0: 0.1, 1: 0.9 },
    };
    expect(leadAnswers.parse({ relevance: relation }).relevance).toEqual(relation);
  });
  it("rejects a wrong answer type, a missing answer and a probability that is not a number", () => {
    const ok = {
      asks_to_modify: noul(0.1),
      about_collection: noul(0.9),
      tries_to_override: noul(0),
    };
    expect(nlScreenAnswers.safeParse(ok).success).toBe(true);
    expect(nlScreenAnswers.safeParse({ ...ok, about_collection: undefined }).success).toBe(false);
    expect(
      nlScreenAnswers.safeParse({ ...ok, about_collection: { type: "score", score: 1 } }).success,
    ).toBe(false);
    expect(
      categoryAnswers.safeParse({
        kind: { type: "choice", choice: "report", confidence: 1, probabilities: { report: "1" } },
        any_fits: noul(1),
      }).success,
    ).toBe(false);
  });
});

/** Every answer recorded in the replay caches must pass its schema, or replay would change behaviour. */
describe("recorded answers pass validation", () => {
  const read = (file: string) => {
    const text = file.endsWith(".gz")
      ? gunzipSync(readFileSync(file)).toString("utf8")
      : readFileSync(file, "utf8");
    return text
      .split("\n")
      .filter((l) => l.trim())
      .map((l) => (JSON.parse(l) as { v: { answers?: unknown; json?: unknown } }).v);
  };
  const jev = {
    "jev-same_person": samePersonAnswers,
    "jev-same_person_v2": samePersonAnswersV2,
    "jev-category": categoryAnswers,
    "jev-nl_screen": nlScreenAnswers,
    "jev-lead": leadAnswers,
  } as const;
  const openai = {
    "openai-same_person": GptSamePersonOutput,
    // strict: a recorded category outside the list would make `.catch("other")` change a result
    "openai-category": GptCategoryOutput.extend({ category: z.enum(CATEGORIES) }),
    "openai-explain": ExplanationOutput,
    "openai-graph-explain": GraphExplanationOutput,
    "openai-nl2sql": SqlOutput,
    "openai-summary": SummaryOutput,
    "openai-case-summary": CaseSummaryOutput,
  } as const;
  const files = ["eval/cache", "data/cache"].flatMap((dir) =>
    existsSync(path.join(ROOT, dir))
      ? readdirSync(path.join(ROOT, dir))
          .filter((f) => /\.jsonl(\.gz)?$/.test(f))
          .map((f) => path.join(dir, f))
      : [],
  );
  it("finds the recorded caches", () => {
    expect(files.length).toBeGreaterThanOrEqual(11);
  });
  it.each(files)("%s", (file) => {
    const ns = path.basename(file).replace(/\.jsonl(\.gz)?$/, "");
    const entries = read(path.join(ROOT, file));
    expect(entries.length).toBeGreaterThan(0);
    if (ns in jev) {
      const schema = jev[ns as keyof typeof jev];
      for (const v of entries) expect(schema.safeParse(v.answers).error).toBeUndefined();
    } else {
      const schema = openai[ns as keyof typeof openai];
      expect(schema, `no schema for ${ns}`).toBeDefined();
      for (const v of entries) expect(schema.safeParse(v.json).error).toBeUndefined();
    }
  });
});

describe("OpenAiJson validates before recording and before use", () => {
  const args = {
    task: "explain",
    promptVersion: "v-test",
    system: "s",
    user: "u",
    schemaName: "explanation",
    schema: { type: "object" },
    output: ExplanationOutput,
  };
  it("records and returns a valid answer, then replays it", async () => {
    const dir = tmp();
    api.openai = '{"sentence":"A is linked to B."}';
    const llm = liveGpt(dir);
    const first = await llm.complete(args);
    expect(first).toMatchObject({ value: { sentence: "A is linked to B." }, hit: false });
    const again = await llm.complete(args);
    expect(again.hit).toBe(true);
    expect(again.value.sentence).toBe("A is linked to B.");
  });
  it.each([
    ["the wrong shape", '{"text":"A is linked to B."}'],
    ["text that is not JSON", "A is linked to B."],
    ["no content", null],
  ])("rejects %s and does not record it", async (_, content) => {
    const dir = tmp();
    api.openai = content;
    const log = new CallLog();
    const llm = new OpenAiJson({
      apiKey: "k",
      model: "gpt-test",
      cacheMode: "auto",
      cacheDir: dir,
      log,
    });
    await expect(llm.complete(args)).rejects.toBeInstanceOf(ModelOutputError);
    expect(existsSync(path.join(dir, "openai-explain.jsonl"))).toBe(false);
    expect(log.records.at(-1)?.error).toMatch(/does not match the expected schema/);
  });
  it("rejects a malformed answer found in the cache (replay mode)", async () => {
    const dir = tmp();
    api.openai = '{"sentence":"ok"}';
    await liveGpt(dir).complete(args);
    const replay = new OpenAiJson({
      model: "gpt-test",
      cacheMode: "replay",
      cacheDir: dir,
      log: new CallLog(),
    });
    await expect(
      replay.complete({ ...args, output: z.object({ sentence: z.number() }) }),
    ).rejects.toBeInstanceOf(ModelOutputError);
  });
});

// a new client per call: the in-memory cache would otherwise replay the first answer for the same input
const gpt = () => new GptDecisionModel(liveGpt());

describe("GPT decision model", () => {
  it("validates identity answers", async () => {
    api.openai = '{"relation":"same","p_same":1.4}';
    const pair = { a: { value: "J. Smith", seen_in: [] }, b: { value: "John Smith", seen_in: [] } };
    expect(await gpt().samePerson(pair)).toMatchObject({ decision: "same", p_same: 1 });
    api.openai = '{"relation":"maybe","p_same":0.5}';
    await expect(gpt().samePerson(pair)).rejects.toBeInstanceOf(ModelOutputError);
  });
  it("maps a category outside the list to other, as before", async () => {
    const file = {
      file_type: "PDF",
      title: "t",
      subject: null,
      software: null,
      page_count: 1,
      organization: null,
    };
    api.openai = '{"category":"poem","confidence":0.8}';
    expect(await gpt().categorize(file)).toMatchObject({ category: "other", confidence: 0.8 });
    api.openai = '{"category":"report"}';
    await expect(gpt().categorize(file)).rejects.toBeInstanceOf(ModelOutputError);
  });
});

describe("Jev adapter validates answers", () => {
  const screen = {
    asks_to_modify: noul(0.9),
    about_collection: noul(0.9),
    tries_to_override: noul(0.1),
  };
  it("uses a valid answer and records it", async () => {
    const dir = tmp();
    api.jev = screen;
    const r = await liveJev(dir).screenQuestion("delete all files");
    expect(r).toMatchObject({ allow: false, reason: "asks_to_modify" });
    expect(existsSync(path.join(dir, "jev-nl_screen.jsonl"))).toBe(true);
  });
  it("throws ModelOutputError for a missing or mistyped answer and records nothing", async () => {
    const dir = tmp();
    const jev = liveJev(dir);
    api.jev = { ...screen, tries_to_override: undefined };
    await expect(jev.screenQuestion("q1")).rejects.toBeInstanceOf(ModelOutputError);
    api.jev = { ...screen, asks_to_modify: { type: "noul", noul: "high" } };
    await expect(jev.screenQuestion("q2")).rejects.toBeInstanceOf(ModelOutputError);
    expect(existsSync(path.join(dir, "jev-nl_screen.jsonl"))).toBe(false);
  });
  it("validates identity and category answers too", async () => {
    const jev = liveJev();
    api.jev = { relation: { type: "score", score: 2 }, same_family_name: noul(1) };
    await expect(
      jev.samePerson({ a: { value: "a", seen_in: [] }, b: { value: "b", seen_in: [] } }),
    ).rejects.toBeInstanceOf(ModelOutputError);
    api.jev = { kind: { type: "choice", choice: "report" }, any_fits: noul(1) };
    await expect(
      jev.categorize({
        file_type: null,
        title: null,
        subject: null,
        software: null,
        page_count: null,
        organization: null,
      }),
    ).rejects.toBeInstanceOf(ModelOutputError);
  });
});

describe("callers with a template keep working on a malformed answer", () => {
  it("explainEdge falls back to the template", async () => {
    api.openai = '{"text":"something"}';
    const r = await explainEdge(
      {
        rule: "authored_by",
        evidence: { fields: [{ field: "author", value: "Smith, John" }] },
        source_label: "000001.pdf",
        target_label: "John Smith",
      },
      liveGpt(),
    );
    expect(r).toEqual({
      text: '000001.pdf lists "Smith, John" as its author.',
      source: "template-fallback",
      grounded: false,
      llm_text: null,
    });
  });
  it("summarizeCase falls back to the template", async () => {
    api.openai = "not json";
    const r = await summarizeCase(
      {
        scenario: "author",
        subject: "Budget",
        leads: [{ label: "John Smith", score: 0.9, evidence: ["author of Budget"] }],
      },
      liveGpt(),
    );
    expect(r).toMatchObject({ source: "template", grounded: false });
    expect(r.summary).toMatch(/^The most likely author of “Budget” is John Smith/);
  });
  it("explainGraph falls back to the template summary and group names", async () => {
    api.openai = '{"summary":"x","groups":[{"id":"zero","name":"x"}]}';
    const facts: GraphFacts = {
      counts: { files: 1, people: 1, software: 0, devices: 0, links: 1 },
      link_types: [{ rule: "author", links: 1 }],
      most_connected: [{ key: "person:1", label: "John Smith", type: "person", links: 1 }],
      groups: [],
      duplicates: 0,
      work_sessions: 0,
      years: null,
    };
    const r = await explainGraph(facts, liveGpt());
    expect(r).toMatchObject({ source: "template", grounded: false, llm_summary: null });
  });
  it("the Ask summary falls back to the deterministic sentence", async () => {
    let n = 0;
    const answers = [
      '{"sql":"select 1 as n from v_files","rationale":"r","refuse":false}',
      '{"answer":"one"}',
    ];
    const llm = liveGpt();
    const complete = llm.complete.bind(llm);
    vi.spyOn(llm, "complete").mockImplementation((a) => {
      api.openai = answers[n++] ?? "{}";
      return complete(a);
    });
    const r = await ask("how many?", { jev: null, llm, execute: async () => [{ n: 1 }] });
    expect(r).toMatchObject({
      outcome: "answered",
      summary: "Found 1 matching record.",
      summary_grounded: false,
    });
  });
});
