import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ask = vi.fn();
const logAsk = vi.fn();
vi.mock("@sg/ai", async () => ({
  ask: (...a: unknown[]) => ask(...a),
  CacheMissError: (await import("@sg/ai/cache")).CacheMissError,
}));
vi.mock("@sg/db", () => ({
  logAsk: (...a: unknown[]) => logAsk(...a),
  readonlyExecutor: () => "ro",
}));
vi.mock("@/lib/ai", () => ({ ai: () => ({ jev: "jev", llm: "llm" }) }));
vi.mock("@/lib/server", () => ({
  db: () => "sql",
  rateLimit: () => true,
  requestContext: async () => ({
    user: "u",
    log: { info: vi.fn(), error: vi.fn() },
  }),
}));

import { CacheMissError } from "@sg/ai/cache";
import { POST } from "@/app/api/ask/route";
import { ASK_NOT_RECORDED } from "@/lib/aiOptions";

const KEYS = ["OPENAI_API_KEY", "JEV_API_KEY", "AI_WEB_CACHE_DIR", "AI_CACHE_MODE", "VERCEL"];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
const post = (question: string) =>
  POST(
    new Request("http://x/api/ask", {
      method: "POST",
      body: JSON.stringify({ question }),
    }),
  );

beforeEach(() => {
  for (const k of KEYS) delete process.env[k];
  ask.mockReset().mockResolvedValue({
    outcome: "answered",
    blocked_layer: null,
    sql: "select 1",
    row_count: 1,
  });
  logAsk.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("POST /api/ask", () => {
  it("says Ask is not configured without a key or a replay cache", async () => {
    const res = await post("How many files?");
    expect(res.status).toBe(503);
    expect(ask).not.toHaveBeenCalled();
  });

  it("answers from a replay cache without keys, with the Jev screen", async () => {
    process.env.AI_WEB_CACHE_DIR = "tests/e2e/cache";
    const res = await post("How many files?");
    expect(res.status).toBe(200);
    expect(ask).toHaveBeenCalledWith("How many files?", {
      jev: "jev",
      llm: "llm",
      execute: "ro",
    });
    expect(logAsk).toHaveBeenCalledWith("sql", expect.objectContaining({ outcome: "answered" }));
  });

  it("runs live with OPENAI_API_KEY and skips the screen without JEV_API_KEY", async () => {
    process.env.OPENAI_API_KEY = "k";
    expect((await post("How many files?")).status).toBe(200);
    expect(ask.mock.calls[0]![1]).toMatchObject({ jev: null });
  });

  it("rejects a too-short question before calling the model", async () => {
    process.env.OPENAI_API_KEY = "k";
    expect((await post("hi")).status).toBe(400);
    expect(ask).not.toHaveBeenCalled();
  });

  it("says when a keyless question is not in the recorded demo set (replay cache miss)", async () => {
    process.env.AI_WEB_CACHE_DIR = "tests/e2e/cache";
    ask.mockRejectedValue(new CacheMissError("0".repeat(64), "openai-nl2sql"));
    const res = await post("How many spreadsheets mention budgets?");
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toEqual({ error: ASK_NOT_RECORDED, code: "not_recorded" });
    expect(body.error).toMatch(/not in the recorded demo set/);
    expect(body.error).toMatch(/OPENAI_API_KEY/);
    expect(logAsk).toHaveBeenCalledWith(
      "sql",
      expect.objectContaining({
        outcome: "error",
        error: expect.stringMatching(/replay cache miss/),
      }),
    );
  });

  it("logs a failure and hides it behind a 502", async () => {
    process.env.AI_WEB_CACHE_DIR = "tests/e2e/cache";
    ask.mockRejectedValue(new Error("replay cache miss"));
    const res = await post("How many files?");
    expect(res.status).toBe(502);
    expect(logAsk).toHaveBeenCalledWith("sql", expect.objectContaining({ outcome: "error" }));
  });
});
