import { beforeEach, describe, expect, it, vi } from "vitest";

const db = { recordStudyEvent: vi.fn(), healthCounts: vi.fn() };
vi.mock("@sg/db", () => db);
vi.mock("@/lib/server", () => ({
  db: () => "sql",
  requestContext: async () => ({ log: { info: vi.fn(), error: vi.fn() } }),
}));

const study = await import("@/app/api/study/route");
const health = await import("@/app/api/health/route");
const post = (body: unknown) =>
  new Request("http://x/api/study", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

beforeEach(() => {
  db.recordStudyEvent.mockReset().mockResolvedValue(undefined);
  db.healthCounts.mockReset();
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
    const res = await health.GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok", files: 19726, migrations: 5 });
    expect(db.healthCounts).toHaveBeenCalledWith("sql");
  });

  it("answers 503 when the database is unreachable", async () => {
    db.healthCounts.mockRejectedValue(new Error("connect ECONNREFUSED"));
    const res = await health.GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "error", error: "connect ECONNREFUSED" });
  });
});
