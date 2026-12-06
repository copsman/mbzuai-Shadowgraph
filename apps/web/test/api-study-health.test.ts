import { beforeEach, describe, expect, it, vi } from "vitest";

const db = { recordStudyEvent: vi.fn(), healthCounts: vi.fn() };
vi.mock("@sg/db", () => db);
const log = { info: vi.fn(), error: vi.fn() };
vi.mock("@/lib/server", () => ({
  db: () => "sql",
  requestContext: async () => ({ requestId: "req-1", log }),
}));

const study = await import("@/app/api/study/route");
const health = await import("@/app/api/health/route");
const post = (body: unknown) =>
  new Request("http://x/api/study", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const healthCheck = () => new Request("http://x/api/health");

beforeEach(() => {
  db.recordStudyEvent.mockReset().mockResolvedValue(undefined);
  db.healthCounts.mockReset();
  Object.values(log).forEach((f) => f.mockReset());
});

describe("POST /api/study", () => {
  it("records a valid event through @sg/db", async () => {
    const start = {
      type: "start",
      participant: "P7",
      condition: "shadowgraph",
      set: "A",
      task: "A2",
    };
    const res = await study.POST(post(start));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(db.recordStudyEvent).toHaveBeenCalledWith("sql", start);

    const sus = {
      type: "sus",
      participant: "P7",
      condition: "spreadsheet",
      answers: [4, 2, 4, 2, 4, 2, 4, 2, 4, 2],
    };
    expect((await study.POST(post(sus))).status).toBe(200);
    expect(db.recordStudyEvent).toHaveBeenLastCalledWith("sql", sus);
  });

  it("rejects malformed events without writing anything", async () => {
    for (const body of [
      "{",
      { type: "start", participant: "someone", condition: "shadowgraph", set: "A", task: "A1" },
      { type: "finish", participant: "P1", task: "C1", answer: "x" },
      { type: "sus", participant: "P1", condition: "shadowgraph", answers: [3, 3, 3] },
      { type: "quit", participant: "P1" },
    ])
      expect((await study.POST(post(body))).status).toBe(400);
    expect(db.recordStudyEvent).not.toHaveBeenCalled();
  });
});

describe("GET /api/health", () => {
  it("reports the file and migration counts", async () => {
    db.healthCounts.mockResolvedValue({ files: 19726, migrations: 5 });
    const res = await health.GET(healthCheck());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok", files: 19726, migrations: 5 });
    expect(db.healthCounts).toHaveBeenCalledWith("sql");
  });

  // regression: the public route returned the database error text (host, role, reason) to anyone
  it.each([
    "connect ECONNREFUSED 10.0.0.5:6543",
    'password authentication failed for user "sg_app"',
    'relation "schema_migrations" does not exist',
  ])(
    "answers 503 without the database error %j, which is logged with the request id",
    async (message) => {
      const err = new Error(message);
      db.healthCounts.mockRejectedValue(err);
      const res = await health.GET(healthCheck());
      expect(res.status).toBe(503);
      const body = await res.text();
      expect(JSON.parse(body)).toEqual({
        status: "error",
        error: "database unavailable",
        request_id: "req-1",
      });
      expect(body).not.toContain(message);
      expect(body).not.toMatch(/ECONNREFUSED|sg_app|6543|schema_migrations/);
      expect(log.error).toHaveBeenCalledWith({ err }, "health check: database unavailable");
    },
  );
});
