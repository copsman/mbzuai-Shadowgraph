import { existsSync } from "node:fs";
import path from "node:path";
import type { CacheMode } from "@sg/ai";

type Env = Record<string, string | undefined>;

export interface WebAiOptions {
  /** Record/replay cache directory (ADR-008), or null for plain live calls. */
  cacheDir: string | null;
  mode: CacheMode;
}

/**
 * The repository root: the nearest folder at or above `from` that holds pnpm-workspace.yaml. `pnpm start` and
 * `pnpm dev` run Next inside apps/web, so paths in the root .env (which next.config.ts loads from two folders up)
 * must not be resolved against the working directory.
 */
export function repoRoot(from: string = process.cwd()): string {
  const start = path.resolve(from);
  for (let dir = start; ; dir = path.dirname(dir)) {
    if (existsSync(path.join(dir, "pnpm-workspace.yaml"))) return dir;
    if (path.dirname(dir) === dir) return start;
  }
}

/**
 * How the web server reaches the models. Hosted (Vercel) it always calls them live and keeps nothing on disk.
 * Locally, AI_WEB_CACHE_DIR points it at a record/replay cache in AI_CACHE_MODE (default `replay`): the keyless
 * end-to-end run replays the calls recorded in tests/e2e/cache, so CI exercises Ask without API keys. A relative
 * AI_WEB_CACHE_DIR is relative to the repository root, wherever the server was started.
 */
export function webAiOptions(env: Env = process.env, cwd: string = process.cwd()): WebAiOptions {
  const dir = env.AI_WEB_CACHE_DIR?.trim();
  if (env.VERCEL || !dir) return { cacheDir: null, mode: "live" };
  const m = env.AI_CACHE_MODE;
  return {
    cacheDir: path.resolve(repoRoot(cwd), dir),
    mode: m === "live" || m === "auto" ? m : "replay",
  };
}

/** Ask's answer to a question outside the replay cache (a keyless run can answer only the recorded questions). */
export const ASK_NOT_RECORDED =
  "This question is not in the recorded demo set, so it cannot be answered without API keys. Try one of the suggested questions, or set OPENAI_API_KEY (and JEV_API_KEY for the question screen) to ask anything.";

/**
 * What Ask can use. Live calls need OPENAI_API_KEY, and the Jev screen needs JEV_API_KEY. A replay cache stands in
 * for both: its calls were recorded with both keys, so replay screens questions too (otherwise the keys differ).
 */
export function askSetup(env: Env = process.env): { available: boolean; screen: boolean } {
  const replay = webAiOptions(env).mode === "replay";
  return { available: replay || !!env.OPENAI_API_KEY, screen: replay || !!env.JEV_API_KEY };
}
