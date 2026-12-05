import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  leakInputFromFile: vi.fn(),
  leakCandidates: vi.fn(),
  peopleOnFiles: vi.fn(),
  authorTarget: vi.fn(),
  authorCandidates: vi.fn(),
  createCase: vi.fn(),
};
vi.mock("@sg/db", () => db);
vi.mock("@/lib/server", () => ({
  db: () => "sql",
  rateLimit: () => true,
  requestContext: async () => ({
    user: "e2e",
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  }),
}));
// the AI summary, when OPENAI_API_KEY is set: a client whose call fails (network, quota, replay miss)
const llm = { model: "test-llm", complete: vi.fn() };
vi.mock("@/lib/ai", () => ({ ai: () => ({ llm }) }));
vi.mock("server-only", () => ({}));

const leakRoute = await import("@/app/api/scenarios/leak/route");
const authorRoute = await import("@/app/api/scenarios/author/route");
const casesRoute = await import("@/app/api/cases/route");
const post = (body: unknown) =>
  new Request("http://x", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const file = (id: number, extra = {}) => ({
  id,
  file_name: `${id}.doc`,
  title: null,
  sha256: "0".repeat(64),
  author: null,
  last_modified_by: null,
  company: null,
  software: null,
  created_at: null,
  ...extra,
});

const savedKey = process.env.OPENAI_API_KEY;
beforeEach(() => {
  Object.values(db).forEach((f) => f.mockReset());
  llm.complete.mockReset().mockRejectedValue(new Error("connect ETIMEDOUT"));
  delete process.env.OPENAI_API_KEY;
});
afterAll(() => {
  if (savedKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = savedKey;
});

describe("POST /api/scenarios/leak", () => {
  it("traces from dropped-file metadata only: the file itself is never sent", async () => {
    db.leakCandidates.mockResolvedValue([file(2, { sha256: "a".repeat(64), title: "Budget" })]);
    db.peopleOnFiles.mockResolvedValue([
      { file_id: 2, identity_id: 9, name: "John Smith", role: "author", generic: false },
    ]);
    const res = await leakRoute.POST(
      post({ input: { sha256: "A".repeat(64), title: "Budget", file_name: "budget.pdf" } }),
    );
    const body = await res.json();
    expect(body.sources[0]).toMatchObject({ item: { id: 2 } });
    expect(body.sources[0].evidence.map((e: { kind: string }) => e.kind)).toEqual([
      "identical_content",
      "same_title",
    ]);
    expect(body.sources[0].score).toBeGreaterThan(0.97); // identical content plus the same title
    expect(body.suspects[0].item.name).toBe("John Smith");
    expect(body.summary).toMatchObject({ source: "template" });
    expect(body.summary.summary).toMatch(/most likely source of “Budget”/);
    expect(body.graph).toEqual(["file:2", "identity:9"]);
    expect(db.leakInputFromFile).not.toHaveBeenCalled();
  });
  it("starts from a collection file, lets the operator override fields, and excludes the file itself", async () => {
    db.leakInputFromFile.mockResolvedValue({
      file_id: 5,
      file_name: "5.doc",
      title: "Old",
      author: "A",
    });
    db.leakCandidates.mockResolvedValue([]);
    db.peopleOnFiles.mockResolvedValue([]);
    const body = await (
      await leakRoute.POST(post({ file_id: 5, input: { title: "New title", author: "" } }))
    ).json();
    expect(db.leakCandidates).toHaveBeenCalledWith(
      "sql",
      expect.objectContaining({ title: "New title", author: "A" }),
      { excludeId: 5 },
    );
    expect(body.summary.summary).toMatch(/No file in the collection resembles “New title”/);
  });
  it("rejects empty or invalid requests and unknown files", async () => {
    expect((await leakRoute.POST(post({}))).status).toBe(400);
    expect((await leakRoute.POST(post({ input: { sha256: "not-a-hash" } }))).status).toBe(400);
    expect((await leakRoute.POST(post("{bad json"))).status).toBe(400);
    db.leakInputFromFile.mockResolvedValue(null);
    expect((await leakRoute.POST(post({ file_id: 999 }))).status).toBe(404);
  });
});

describe("POST /api/scenarios/author", () => {
  it("ranks people whose other files resemble the document and reports the recorded author", async () => {
    db.authorTarget.mockResolvedValue({
      id: 1,
      file_name: "x.xls",
      title: "Budget plan",
      company: "NOAA",
      software: "microsoft excel 9",
      created_at: "2004-10-01T09:00:00Z",
      author: "Administrator",
    });
    db.authorCandidates.mockResolvedValue([
      {
        file_id: 2,
        identity_id: 7,
        name: "Ann",
        title: null,
        company: "NOAA",
        software: "microsoft excel 9",
        created_at: "2004-10-01T09:03:00Z",
        generic: false,
      },
    ]);
    const body = await (await authorRoute.POST(post({ file_id: 1 }))).json();
    expect(body.recorded_author).toBe("Administrator");
    expect(body.leads[0]).toMatchObject({ item: { identity_id: 7, name: "Ann" } });
    expect(body.leads[0].evidence[0].kind).toBe("same_work_session");
  });
});

describe("case summaries when the AI summary fails", () => {
  const author = () => {
    db.authorTarget.mockResolvedValue({
      id: 1,
      file_name: "x.xls",
      title: "Budget plan",
      company: "NOAA",
      software: "microsoft excel 9",
      created_at: "2004-10-01T09:00:00Z",
      author: null,
    });
    db.authorCandidates.mockResolvedValue([
      {
        file_id: 2,
        identity_id: 7,
        name: "Ann",
        title: null,
        company: "NOAA",
        software: "microsoft excel 9",
        created_at: "2004-10-01T09:03:00Z",
        generic: false,
      },
    ]);
  };

  it("“Who wrote this?” falls back to the template summary, not an empty one (regression)", async () => {
    process.env.OPENAI_API_KEY = "k";
    author();
    const body = await (await authorRoute.POST(post({ file_id: 1 }))).json();
    expect(llm.complete).toHaveBeenCalled();
    expect(body.summary.source).toBe("template");
    expect(body.summary.summary).toMatch(/^The most likely author of “Budget plan” is Ann \(score/);
  });

  it("gives the same summary as a run without a key", async () => {
    author();
    const keyless = await (await authorRoute.POST(post({ file_id: 1 }))).json();
    process.env.OPENAI_API_KEY = "k";
    author();
    const failed = await (await authorRoute.POST(post({ file_id: 1 }))).json();
    expect(failed.summary).toEqual(keyless.summary);
  });

  it("the leak trace does the same", async () => {
    process.env.OPENAI_API_KEY = "k";
    db.leakCandidates.mockResolvedValue([file(2, { sha256: "a".repeat(64), title: "Budget" })]);
    db.peopleOnFiles.mockResolvedValue([]);
    const body = await (
      await leakRoute.POST(post({ input: { sha256: "a".repeat(64), title: "Budget" } }))
    ).json();
    expect(llm.complete).toHaveBeenCalled();
    expect(body.summary).toMatchObject({ source: "template" });
    expect(body.summary.summary).toMatch(/most likely source of “Budget”/);
  });
});

describe("POST /api/cases", () => {
  it("saves a valid case for the signed-in user", async () => {
    db.createCase.mockResolvedValue(11);
    const res = await casesRoute.POST(
      post({ scenario: "leak", title: " Leak ", inputs: {}, results: { sources: [] } }),
    );
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 11 });
    expect(db.createCase).toHaveBeenCalledWith(
      "sql",
      expect.objectContaining({ scenario: "leak", title: "Leak", created_by: "e2e", notes: null }),
    );
  });
  it("stores nested inputs and results as JSON, unchanged", async () => {
    db.createCase.mockResolvedValue(12);
    const inputs = { fileId: 3, options: { window: 10, rules: ["authored_by"], note: null } };
    const results = { sources: [{ id: 1, score: 0.5, evidence: [{ kind: "same_author" }] }] };
    const res = await casesRoute.POST(post({ scenario: "author", title: "Who", inputs, results }));
    expect(res.status).toBe(201);
    expect(db.createCase).toHaveBeenCalledWith(
      "sql",
      expect.objectContaining({ inputs, results, summary: null }),
    );
  });
  it("rejects inputs or results that are not JSON objects", async () => {
    expect(
      (await casesRoute.POST(post({ scenario: "leak", title: "x", inputs: [1] }))).status,
    ).toBe(400);
    expect(
      (await casesRoute.POST(post({ scenario: "leak", title: "x", results: "x" }))).status,
    ).toBe(400);
    expect(db.createCase).not.toHaveBeenCalled();
  });
  it("rejects unknown scenarios, empty titles, malformed and oversized bodies", async () => {
    expect((await casesRoute.POST(post({ scenario: "spy", title: "x" }))).status).toBe(400);
    expect((await casesRoute.POST(post({ scenario: "leak", title: "  " }))).status).toBe(400);
    expect((await casesRoute.POST(post("{"))).status).toBe(400);
    expect(
      (
        await casesRoute.POST(
          post({ scenario: "leak", title: "x", results: { big: "x".repeat(300_001) } }),
        )
      ).status,
    ).toBe(413);
    expect(db.createCase).not.toHaveBeenCalled();
  });
});
