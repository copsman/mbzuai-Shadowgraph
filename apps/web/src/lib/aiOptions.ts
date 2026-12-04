import path from "node:path";
import type { CacheMode } from "@sg/ai";

type Env = Record<string, string | undefined>;

export interface WebAiOptions {
  /** Record/replay cache directory (ADR-008), or null for plain live calls. */
  cacheDir: string | null;
  mode: CacheMode;
}

/**
 * How the web server reaches the models. Hosted (Vercel) it always calls them live and keeps nothing on disk.
 * Locally, AI_WEB_CACHE_DIR points it at a record/replay cache in AI_CACHE_MODE (default `replay`): the keyless
 * end-to-end run replays the calls recorded in tests/e2e/cache, so CI exercises Ask without API keys.
 */
export function webAiOptions(env: Env = process.env): WebAiOptions {
  const dir = env.AI_WEB_CACHE_DIR?.trim();
  if (env.VERCEL || !dir) return { cacheDir: null, mode: "live" };
  const m = env.AI_CACHE_MODE;
  return { cacheDir: path.resolve(dir), mode: m === "live" || m === "auto" ? m : "replay" };
}

/**
 * What Ask can use. Live calls need OPENAI_API_KEY, and the Jev screen needs JEV_API_KEY. A replay cache stands in
 * for both: its calls were recorded with both keys, so replay screens questions too (otherwise the keys differ).
 */
export function askSetup(env: Env = process.env): { available: boolean; screen: boolean } {
  const replay = webAiOptions(env).mode === "replay";
  return { available: replay || !!env.OPENAI_API_KEY, screen: replay || !!env.JEV_API_KEY };
}
