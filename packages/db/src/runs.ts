import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import type { Sql } from "./client";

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
export async function startRun(
  sql: Sql,
  stage: string,
  params: Record<string, unknown> = {},
): Promise<number> {
  const [row] = await sql<{ id: number }[]>`
    insert into pipeline_runs (stage, git_sha, config_hash, params)
    values (${stage}, ${gitSha()}, ${configHash(params)}, ${sql.json(params as never)})
    returning id`;
  return Number(row!.id);
}

export async function finishRun(
  sql: Sql,
  id: number,
  status: "ok" | "failed",
  counts: Record<string, unknown> = {},
  errors: Record<string, unknown> = {},
): Promise<void> {
  await sql`
    update pipeline_runs
    set finished_at = now(), status = ${status}, counts = ${sql.json(counts as never)}, errors = ${sql.json(errors as never)}
    where id = ${id}`;
}
