import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
if (existsSync(path.join(ROOT, ".env"))) process.loadEnvFile(path.join(ROOT, ".env"));
export const RESULTS = path.join(ROOT, "eval/results");
export const METRICS_FILE = path.join(RESULTS, "metrics.json");

export function readJson<T>(rel: string): T {
  return JSON.parse(readFileSync(path.join(ROOT, rel), "utf8")) as T;
}

/** Writes eval/results/<name>.json (full detail) and merges headline metrics into metrics.json. */
export function writeResult(
  name: string,
  detail: unknown,
  metrics: Record<string, number | boolean | null> = {},
): void {
  mkdirSync(RESULTS, { recursive: true });
  writeFileSync(path.join(RESULTS, `${name}.json`), JSON.stringify(detail, null, 2) + "\n");
  const all = existsSync(METRICS_FILE)
    ? (JSON.parse(readFileSync(METRICS_FILE, "utf8")) as Record<string, unknown>)
    : {};
  for (const [k, v] of Object.entries(metrics))
    all[k] = typeof v === "number" ? Math.round(v * 10000) / 10000 : v;
  const sorted = Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(METRICS_FILE, JSON.stringify(sorted, null, 2) + "\n");
}

export function writeMarkdown(name: string, md: string): void {
  mkdirSync(RESULTS, { recursive: true });
  writeFileSync(path.join(RESULTS, `${name}.md`), md.trimEnd() + "\n");
}

export const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
