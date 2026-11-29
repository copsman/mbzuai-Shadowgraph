import { createSql, type Sql } from "./client";

let ro: Sql | undefined;

/**
 * Executor for model-generated SQL (layer d): connects as sg_readonly (SELECT on the query views
 * only), inside a READ ONLY transaction with a 3 s statement timeout.
 */
export function readonlyExecutor(
  url = process.env.DATABASE_URL_READONLY,
): (sql: string) => Promise<Record<string, unknown>[]> {
  if (!url) throw new Error("DATABASE_URL_READONLY is not configured");
  ro ??= createSql(url, 3);
  return async (text: string) =>
    (await ro!.begin("read only", async (tx) => {
      await tx`set local statement_timeout = 3000`;
      return tx.unsafe(text);
    })) as unknown as Record<string, unknown>[];
}

export async function closeReadonly(): Promise<void> {
  await ro?.end({ timeout: 5 });
  ro = undefined;
}
