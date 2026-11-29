import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";

export type CacheMode = "live" | "replay" | "auto";

export class CacheMissError extends Error {
  constructor(
    public readonly key: string,
    namespace: string,
  ) {
    super(
      `replay cache miss in ${namespace} (${key.slice(0, 12)}): a prompt, model or input changed; run live to re-record`,
    );
  }
}

export function cacheKey(parts: unknown): string {
  return createHash("sha256").update(stableStringify(parts)).digest("hex");
}

export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  return `{${Object.keys(v as object)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify((v as Record<string, unknown>)[k])}`)
    .join(",")}}`;
}

/**
 * Record/replay cache for model calls (ADR-008). Each namespace is an append-only JSONL file
 * committed under eval/cache/, so evaluation numbers reproduce offline without API keys.
 *  - live:   always call the API and record
 *  - replay: never call the API; a miss throws CacheMissError (used by CI and graders)
 *  - auto:   replay on hit, otherwise call and record
 */
export class ReplayCache {
  private entries = new Map<string, unknown>();
  private readonly file: string | null;

  constructor(
    public readonly namespace: string,
    public readonly mode: CacheMode,
    dir: string | null,
  ) {
    this.file = dir ? path.join(dir, `${namespace}.jsonl`) : null;
    const texts: string[] = [];
    if (this.file && existsSync(this.file + ".gz"))
      texts.push(gunzipSync(readFileSync(this.file + ".gz")).toString("utf8"));
    if (this.file && existsSync(this.file)) texts.push(readFileSync(this.file, "utf8"));
    for (const text of texts) {
      for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        const { k, v } = JSON.parse(line) as { k: string; v: unknown };
        this.entries.set(k, v);
      }
    }
  }

  get size(): number {
    return this.entries.size;
  }

  async getOrCall<T>(parts: unknown, call: () => Promise<T>): Promise<{ value: T; hit: boolean }> {
    const k = cacheKey(parts);
    if (this.mode !== "live" && this.entries.has(k))
      return { value: this.entries.get(k) as T, hit: true };
    if (this.mode === "replay") throw new CacheMissError(k, this.namespace);
    const value = await call();
    this.entries.set(k, value);
    if (this.file) {
      mkdirSync(path.dirname(this.file), { recursive: true });
      appendFileSync(this.file, JSON.stringify({ k, v: value }) + "\n");
    }
    return { value, hit: false };
  }
}
