import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as SgAi from "@sg/ai";

// The web server's model clients take their keys and model names from @sg/ai's zod-validated loadAiConfig, the
// configuration the worker and the evaluations use, instead of a second copy of the defaults.
const createModels = vi.fn((..._args: unknown[]) => ({ llm: "llm" }));
const loadAiConfig = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@sg/db", () => ({ getSql: () => "sql" }));
vi.mock("@sg/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof SgAi>()),
  createModels,
  loadAiConfig,
}));
const actual = await vi.importActual<typeof SgAi>("@sg/ai");

const KEYS = [
  "OPENAI_API_KEY",
  "OPENAI_MODEL",
  "JEV_API_KEY",
  "JEV_MODEL",
  "AI_CACHE_MODE",
  "AI_WEB_CACHE_DIR",
  "VERCEL",
];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));

beforeEach(() => {
  for (const k of KEYS) delete process.env[k];
  createModels.mockClear();
  loadAiConfig.mockReset().mockImplementation(actual.loadAiConfig);
  vi.resetModules(); // ai() builds its clients once per server
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("ai() model configuration", () => {
  it("uses loadAiConfig: environment values, its defaults, and the web server's cache mode", async () => {
    process.env.OPENAI_API_KEY = "sk-test";
    process.env.OPENAI_MODEL = "test-openai-model";
    process.env.AI_CACHE_MODE = "auto"; // ignored without AI_WEB_CACHE_DIR: hosted calls are live
    const { ai } = await import("@/lib/ai");
    ai();
    expect(loadAiConfig).toHaveBeenCalledTimes(1);
    expect(createModels).toHaveBeenCalledWith({
      cacheDir: null,
      sql: "sql",
      config: {
        OPENAI_API_KEY: "sk-test",
        OPENAI_MODEL: "test-openai-model",
        JEV_API_KEY: undefined,
        JEV_MODEL: actual.loadAiConfig({ ...process.env, JEV_MODEL: undefined }).JEV_MODEL,
        AI_CACHE_MODE: "live",
      },
    });
  });

  it("replays from a local cache directory, whatever AI_CACHE_MODE says otherwise", async () => {
    process.env.AI_WEB_CACHE_DIR = "tests/e2e/cache";
    process.env.AI_CACHE_MODE = "bogus"; // not a mode: the web server falls back to replay instead of crashing
    const { ai } = await import("@/lib/ai");
    ai();
    const opts = createModels.mock.calls[0]![0] as {
      cacheDir: string;
      config: { AI_CACHE_MODE: string };
    };
    expect(opts.cacheDir).toMatch(/tests[/\\]e2e[/\\]cache$/);
    expect(opts.config.AI_CACHE_MODE).toBe("replay");
  });

  it("builds the clients once", async () => {
    const { ai } = await import("@/lib/ai");
    expect(ai()).toBe(ai());
    expect(createModels).toHaveBeenCalledTimes(1);
  });
});
