import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import type { JsonObject } from "@sg/core";
import type { Queryable, Sql } from "./client";

export function gitSha(): string | null {
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA;
  try {
    return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return null;
  }
}

export function configHash(params: unknown): string {
  return createHash("sha256").update(JSON.stringify(params)).digest("hex").slice(0, 16);
}

/** Records one pipeline stage in pipeline_runs (git SHA, config hash, counts, errors). */
export async function startRun(sql: Sql, stage: string, params: JsonObject = {}): Promise<number> {
  const [row] = await sql<{ id: number }[]>`
    insert into pipeline_runs (stage, git_sha, config_hash, params)
    values (${stage}, ${gitSha()}, ${configHash(params)}, ${sql.json(params)})
    returning id`;
  return Number(row!.id);
}

export async function finishRun(
  sql: Sql,
  id: number,
  status: "ok" | "failed",
  counts: JsonObject = {},
  errors: JsonObject = {},
): Promise<void> {
  await sql`
    update pipeline_runs
    set finished_at = now(), status = ${status}, counts = ${sql.json(counts)}, errors = ${sql.json(errors)}
    where id = ${id}`;
}

/** One model call, as the AI call log records it (cost in USD; null when the model has no price). */
export type ModelCallRow = {
  provider: "typesafe" | "openai";
  model: string;
  task: string;
  prompt_version: string;
  cache_hit: boolean;
  latency_ms: number;
  input_tokens: number | null;
  output_tokens: number | null;
  cost_usd: number | null;
  error: string | null;
};

/** Persists one model call in llm_calls (observability; the AI call log decides what to record). */
export async function logModelCall(sql: Queryable, row: ModelCallRow): Promise<void> {
  await sql`insert into llm_calls ${sql(row)}`;
}
