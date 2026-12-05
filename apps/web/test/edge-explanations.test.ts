import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { edgeExplanationMode, explanationIsCurrent, isTemplateSource } from "@/lib/explanations";

const db = { edgeDetail: vi.fn(), saveExplanation: vi.fn() };
vi.mock("@sg/db", () => db);
const llm = { model: "test-llm", complete: vi.fn() };
vi.mock("@/lib/ai", () => ({ ai: () => ({ llm }) }));
vi.mock("@/lib/server", () => ({
  db: () => "sql",
  rateLimit: () => true,
  requestContext: async () => ({ user: "e2e", log: { info: vi.fn(), error: vi.fn() } }),
}));

const { GET } = await import("@/app/api/edges/[id]/route");

const KEYS = ["EDGE_EXPLANATIONS", "OPENAI_API_KEY"];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
const edge = (stored: { explanation: string | null; explanation_source: string | null }) => ({
  id: 7,
  src_type: "file",
  src_id: 1,
  dst_type: "person",
  dst_id: 2,
  rule: "authored_by",
  generic: false,
  evidence: { fields: [{ file_id: 1, field: "author", value: "Smith" }] },
  source_label: "report.doc",
  target_label: "Smith",
  ...stored,
});
const TEMPLATE = 'report.doc lists "Smith" as its author.';
const request = (explain: boolean) =>
  GET(new Request(`http://x/api/edges/7${explain ? "?explain=1" : ""}`), {
    params: Promise.resolve({ id: "7" }),
  });

beforeEach(() => {
  for (const k of KEYS) delete process.env[k];
  db.edgeDetail.mockReset();
  db.saveExplanation.mockReset().mockResolvedValue(undefined);
  llm.complete.mockReset().mockResolvedValue({
    value: { sentence: "Smith is the author named in report.doc." },
    hit: false,
    latencyMs: 1,
  });
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("edgeExplanationMode", () => {
  it.each([
    [{}, "template"],
    [{ OPENAI_API_KEY: "k" }, "template"], // a key alone no longer turns GPT on
    [{ EDGE_EXPLANATIONS: "llm" }, "template"], // GPT needs a key
    [{ EDGE_EXPLANATIONS: "llm", OPENAI_API_KEY: "k" }, "llm"],
    [{ EDGE_EXPLANATIONS: " LLM ", OPENAI_API_KEY: "k" }, "llm"],
    [{ EDGE_EXPLANATIONS: "template", OPENAI_API_KEY: "k" }, "template"],
    [{ EDGE_EXPLANATIONS: "gpt", OPENAI_API_KEY: "k" }, "template"],
  ])("%j → %s", (env, mode) => {
    expect(edgeExplanationMode(env)).toBe(mode);
  });
});

describe("explanationIsCurrent", () => {
  it.each([
    [null, null, "template", false],
    ["text", null, "template", false],
    ["text", "template", "template", true],
    ["text", "template-fallback", "template", true],
    ["text", "gpt-model", "template", false],
    ["text", "gpt-model", "llm", true],
    ["text", "template-fallback", "llm", true],
    ["text", "template", "llm", false],
  ] as const)("%j from %j in %s mode → %s", (explanation, source, mode, current) => {
    expect(
      explanationIsCurrent({ explanation, explanation_source: source }, mode as "template" | "llm"),
    ).toBe(current);
  });
  it("knows which sources the template wrote", () => {
    expect(isTemplateSource("template")).toBe(true);
    expect(isTemplateSource("template-fallback")).toBe(true);
    expect(isTemplateSource("gpt-model")).toBe(false);
    expect(isTemplateSource(null)).toBe(false);
  });
});

describe("GET /api/edges/:id?explain=1", () => {
  it("uses the template by default, even when OPENAI_API_KEY is set", async () => {
    process.env.OPENAI_API_KEY = "k";
    db.edgeDetail.mockResolvedValue(edge({ explanation: null, explanation_source: null }));
    const body = await (await request(true)).json();
    expect(body).toMatchObject({ explanation: TEMPLATE, explanation_source: "template" });
    expect(llm.complete).not.toHaveBeenCalled();
    expect(db.saveExplanation).toHaveBeenCalledWith("sql", 7, TEMPLATE, "template");
  });

  it("asks GPT only with EDGE_EXPLANATIONS=llm and a key", async () => {
    process.env.OPENAI_API_KEY = "k";
    process.env.EDGE_EXPLANATIONS = "llm";
    db.edgeDetail.mockResolvedValue(edge({ explanation: null, explanation_source: null }));
    const body = await (await request(true)).json();
    expect(llm.complete).toHaveBeenCalledTimes(1);
    expect(body).toMatchObject({
      explanation: "Smith is the author named in report.doc.",
      explanation_source: "test-llm",
    });
  });

  it("regenerates a GPT explanation cached earlier with the template, and withholds it until then", async () => {
    process.env.OPENAI_API_KEY = "k";
    db.edgeDetail.mockResolvedValue(
      edge({ explanation: "An older GPT sentence.", explanation_source: "test-llm" }),
    );
    const plain = await (await request(false)).json();
    expect(plain).toMatchObject({ explanation: null, explanation_source: null });
    expect(db.saveExplanation).not.toHaveBeenCalled();

    db.edgeDetail.mockResolvedValue(
      edge({ explanation: "An older GPT sentence.", explanation_source: "test-llm" }),
    );
    const explained = await (await request(true)).json();
    expect(explained).toMatchObject({ explanation: TEMPLATE, explanation_source: "template" });
    expect(db.saveExplanation).toHaveBeenCalledWith("sql", 7, TEMPLATE, "template");
    expect(llm.complete).not.toHaveBeenCalled();
  });

  it("returns a stored explanation of the configured mode without regenerating it", async () => {
    db.edgeDetail.mockResolvedValue(
      edge({ explanation: TEMPLATE, explanation_source: "template" }),
    );
    const body = await (await request(true)).json();
    expect(body.explanation).toBe(TEMPLATE);
    expect(db.saveExplanation).not.toHaveBeenCalled();
  });
});
