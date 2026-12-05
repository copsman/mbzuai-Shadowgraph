import { beforeEach, describe, expect, it, vi } from "vitest";

// Every data route answers an unexpected error (here: the database call throws) with a logged JSON 500.
const db = {
  neighborhood: vi.fn(),
  expandNodes: vi.fn(),
  findPaths: vi.fn(),
  subgraph: vi.fn(),
  edgeDetail: vi.fn(),
  saveExplanation: vi.fn(),
  leakInputFromFile: vi.fn(),
  leakCandidates: vi.fn(),
  peopleOnFiles: vi.fn(),
  authorTarget: vi.fn(),
  authorCandidates: vi.fn(),
  createCase: vi.fn(),
  saveIdentityFeedback: vi.fn(),
  recordStudyEvent: vi.fn(),
};
vi.mock("@sg/db", () => db);
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const context = vi.fn();
vi.mock("@/lib/server", () => ({
  db: () => "sql",
  rateLimit: () => true,
  requestContext: () => context(),
}));
vi.mock("@/lib/ai", () => ({ ai: () => ({}) }));
vi.mock("server-only", () => ({}));

const { SERVER_ERROR, withErrors } = await import("@/lib/withErrors");

const get = (url: string) => new Request(`http://x${url}`);
const post = (url: string, body: unknown) =>
  new Request(`http://x${url}`, { method: "POST", body: JSON.stringify(body) });

beforeEach(() => {
  Object.values(db).forEach((f) => f.mockReset().mockRejectedValue(new Error("db down")));
  Object.values(log).forEach((f) => f.mockReset());
  context.mockReset().mockResolvedValue({ requestId: "req-1", user: "e2e", log });
  delete process.env.OPENAI_API_KEY;
});

describe("withErrors", () => {
  it("passes a handler's own answer through unchanged", async () => {
    const handler = withErrors(async (n: number) => Response.json({ n }, { status: 201 }));
    const res = await handler(3);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ n: 3 });
    expect(log.error).not.toHaveBeenCalled();
  });

  it("answers a thrown error with a JSON 500 and logs it with the request's logger", async () => {
    const err = new Error("connect ECONNREFUSED");
    const res = await withErrors(async (_req: Request) => {
      throw err;
    })(get("/api/thing?x=1"));
    expect(res.status).toBe(500);
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
    expect(await res.json()).toEqual({ error: SERVER_ERROR, request_id: "req-1" });
    expect(log.error).toHaveBeenCalledWith(
      { err, method: "GET", path: "/api/thing" },
      "request failed",
    );
  });

  it("still answers 500 when the request context itself is unavailable", async () => {
    context.mockRejectedValue(new Error("headers() outside a request"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await withErrors(async () => {
      throw new Error("boom");
    })();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: SERVER_ERROR });
    expect(spy).toHaveBeenCalled();
  });
});

describe("data routes when the database call throws", () => {
  const cases: [string, () => Promise<Response>, keyof typeof db][] = [
    [
      "GET /api/graph",
      async () => (await import("@/app/api/graph/route")).GET(get("/api/graph?node=file:1")),
      "neighborhood",
    ],
    [
      "GET /api/graph/expand",
      async () =>
        (await import("@/app/api/graph/expand/route")).GET(get("/api/graph/expand?nodes=file:1")),
      "expandNodes",
    ],
    [
      "GET /api/graph/path",
      async () =>
        (await import("@/app/api/graph/path/route")).GET(
          get("/api/graph/path?from=file:1&to=person:2"),
        ),
      "findPaths",
    ],
    [
      "POST /api/graph/explain",
      async () =>
        (await import("@/app/api/graph/explain/route")).POST(
          post("/api/graph/explain", { nodes: ["file:1"] }),
        ),
      "subgraph",
    ],
    [
      "POST /api/graph/leads",
      async () =>
        (await import("@/app/api/graph/leads/route")).POST(
          post("/api/graph/leads", { question: "who wrote it?", nodes: ["file:1"] }),
        ),
      "subgraph",
    ],
    [
      "GET /api/edges/:id",
      async () =>
        (await import("@/app/api/edges/[id]/route")).GET(get("/api/edges/5"), {
          params: Promise.resolve({ id: "5" }),
        }),
      "edgeDetail",
    ],
    [
      "POST /api/scenarios/leak",
      async () =>
        (await import("@/app/api/scenarios/leak/route")).POST(
          post("/api/scenarios/leak", { file_id: 1 }),
        ),
      "leakInputFromFile",
    ],
    [
      "POST /api/scenarios/author",
      async () =>
        (await import("@/app/api/scenarios/author/route")).POST(
          post("/api/scenarios/author", { file_id: 1 }),
        ),
      "authorTarget",
    ],
    [
      "GET /api/scenarios/clues",
      async () =>
        (await import("@/app/api/scenarios/clues/route")).GET(get("/api/scenarios/clues?file=1")),
      "leakInputFromFile",
    ],
    [
      "POST /api/cases",
      async () =>
        (await import("@/app/api/cases/route")).POST(
          post("/api/cases", { scenario: "leak", title: "Case" }),
        ),
      "createCase",
    ],
    [
      "POST /api/identity-feedback",
      async () =>
        (await import("@/app/api/identity-feedback/route")).POST(
          post("/api/identity-feedback", { a: "smith j", b: "smith john", verdict: "same" }),
        ),
      "saveIdentityFeedback",
    ],
    [
      "POST /api/study",
      async () =>
        (await import("@/app/api/study/route")).POST(
          post("/api/study", {
            type: "finish",
            participant: "P1",
            task: "A1",
            answer: "x",
          }),
        ),
      "recordStudyEvent",
    ],
  ];

  it.each(cases)("%s answers a logged JSON 500", async (_name, call, fn) => {
    const res = await call();
    expect(db[fn]).toHaveBeenCalled();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: SERVER_ERROR, request_id: "req-1" });
    expect(log.error).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.objectContaining({ message: "db down" }) }),
      "request failed",
    );
  });
});
