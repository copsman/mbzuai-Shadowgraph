import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { askSetup, repoRoot, webAiOptions } from "@/lib/aiOptions";

const ROOT = path.resolve(__dirname, "../../..");

describe("webAiOptions (record/replay in the web server)", () => {
  it("calls the models live with no disk cache by default", () => {
    expect(webAiOptions({})).toEqual({ cacheDir: null, mode: "live" });
    expect(webAiOptions({ AI_CACHE_MODE: "replay" })).toEqual({ cacheDir: null, mode: "live" });
    expect(webAiOptions({ AI_WEB_CACHE_DIR: "  " })).toEqual({ cacheDir: null, mode: "live" });
  });

  it("replays from AI_WEB_CACHE_DIR unless AI_CACHE_MODE asks to record", () => {
    const dir = "tests/e2e/cache";
    expect(webAiOptions({ AI_WEB_CACHE_DIR: dir })).toEqual({
      cacheDir: path.resolve(dir),
      mode: "replay",
    });
    expect(webAiOptions({ AI_WEB_CACHE_DIR: dir, AI_CACHE_MODE: "auto" }).mode).toBe("auto");
    expect(webAiOptions({ AI_WEB_CACHE_DIR: dir, AI_CACHE_MODE: "live" }).mode).toBe("live");
    expect(webAiOptions({ AI_WEB_CACHE_DIR: dir, AI_CACHE_MODE: "bogus" }).mode).toBe("replay");
  });

  it("resolves a relative cache directory against the repository root, not apps/web (regression)", () => {
    // `pnpm start` runs Next inside apps/web; the documented AI_WEB_CACHE_DIR=tests/e2e/cache missed every question
    vi.spyOn(process, "cwd").mockReturnValue(path.join(ROOT, "apps/web"));
    expect(webAiOptions({ AI_WEB_CACHE_DIR: "tests/e2e/cache" }).cacheDir).toBe(
      path.join(ROOT, "tests/e2e/cache"),
    );
  });

  it("keeps an absolute cache directory as it is", () => {
    expect(webAiOptions({ AI_WEB_CACHE_DIR: "/srv/cache" }, path.join(ROOT, "apps/web"))).toEqual({
      cacheDir: "/srv/cache",
      mode: "replay",
    });
  });

  it("never uses a disk cache when hosted on Vercel", () => {
    expect(
      webAiOptions({ VERCEL: "1", AI_WEB_CACHE_DIR: "/tmp/x", AI_CACHE_MODE: "replay" }),
    ).toEqual({ cacheDir: null, mode: "live" });
  });
});

describe("askSetup", () => {
  it("needs OPENAI_API_KEY for live calls, and JEV_API_KEY for the screen", () => {
    expect(askSetup({})).toEqual({ available: false, screen: false });
    expect(askSetup({ OPENAI_API_KEY: "k" })).toEqual({ available: true, screen: false });
    expect(askSetup({ OPENAI_API_KEY: "k", JEV_API_KEY: "j" })).toEqual({
      available: true,
      screen: true,
    });
  });

  it("replays without keys, screen included (the recording used both keys)", () => {
    expect(askSetup({ AI_WEB_CACHE_DIR: "c" })).toEqual({ available: true, screen: true });
  });

  it("records only with a key", () => {
    expect(askSetup({ AI_WEB_CACHE_DIR: "c", AI_CACHE_MODE: "auto" })).toEqual({
      available: false,
      screen: false,
    });
  });

  it("stays live on Vercel even when a cache directory is set", () => {
    expect(askSetup({ VERCEL: "1", AI_WEB_CACHE_DIR: "c" })).toEqual({
      available: false,
      screen: false,
    });
  });
});

describe("repoRoot", () => {
  it("finds the folder with pnpm-workspace.yaml from the repository or any folder inside it", () => {
    expect(repoRoot(ROOT)).toBe(ROOT);
    expect(repoRoot(path.join(ROOT, "apps/web"))).toBe(ROOT);
    expect(repoRoot(path.join(ROOT, "apps/web/src/lib"))).toBe(ROOT);
  });

  it("falls back to the starting folder outside a workspace", () => {
    const dir = path.join(mkdtempSync(path.join(tmpdir(), "sg-root-")), "a/b");
    mkdirSync(dir, { recursive: true });
    expect(repoRoot(dir)).toBe(dir);
  });
});
