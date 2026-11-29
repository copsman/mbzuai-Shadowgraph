import type { Sql } from "@sg/db";
import { logger } from "@sg/db";
import { costUsd } from "./config";

export interface CallRecord {
  provider: "typesafe" | "openai";
  model: string;
  task: string;
  prompt_version: string;
  cache_hit: boolean;
  latency_ms: number;
  input_tokens?: number;
  output_tokens?: number;
  error?: string;
}

/** Observability sink for every model call: structured log line + optional llm_calls row. */
export class CallLog {
  readonly records: (CallRecord & { cost_usd: number | null })[] = [];

  constructor(private readonly sql: Sql | null = null) {}

  async log(r: CallRecord): Promise<void> {
    const cost = r.cache_hit ? 0 : costUsd(r.model, r.input_tokens, r.output_tokens);
    const rec = { ...r, cost_usd: cost };
    this.records.push(rec);
    logger.debug({ llm: rec }, "model call");
    if (this.sql) {
      try {
        await this.sql`insert into llm_calls ${this.sql({
          provider: r.provider,
          model: r.model,
          task: r.task,
          prompt_version: r.prompt_version,
          cache_hit: r.cache_hit,
          latency_ms: r.latency_ms,
          input_tokens: r.input_tokens ?? null,
          output_tokens: r.output_tokens ?? null,
          cost_usd: cost,
          error: r.error ?? null,
        } as never)}`;
      } catch (err) {
        logger.warn({ err }, "could not persist llm call log");
      }
    }
  }
}

/** Retries a call with exponential backoff on transient failures (429/5xx/network). */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 4, baseMs = 500): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      const status = (err as { status?: number }).status;
      const transient = status === undefined || status === 429 || status >= 500;
      if (!transient || i === attempts - 1) break;
      await new Promise((r) => setTimeout(r, baseMs * 2 ** i + Math.random() * 100));
    }
  }
  throw last;
}
