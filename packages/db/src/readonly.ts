import { createSql, type Sql } from "./client";

const pools = new Map<string, Sql>();

/**
 * Executor for model-generated SQL (layer d): connects as sg_readonly (SELECT on the query views
 * only), inside a READ ONLY transaction with a 3 s statement timeout.
 */
export function readonlyExecutor(
  url = process.env.DATABASE_URL_READONLY,
): (sql: string) => Promise<Record<string, unknown>[]> {
  if (!url) throw new Error("DATABASE_URL_READONLY is not configured");
  const u = url;
  if (!pools.has(u)) pools.set(u, createSql(u, 3));
  const ro = pools.get(u)!;
  return async (text: string) =>
    (await ro.begin("read only", async (tx) => {
      await tx`set local statement_timeout = 3000`;
      return tx.unsafe(text);
    })) as unknown as Record<string, unknown>[];
}

/**
 * Sets the password of the read-only role (owner connection). ALTER ROLE takes no bind parameters, so the
 * password is written as an escaped string literal.
 */
export async function setReadonlyPassword(sql: Sql, password: string): Promise<void> {
  await sql.unsafe(`alter role sg_readonly password '${password.replace(/'/g, "''")}'`);
}

export async function closeReadonly(): Promise<void> {
  await Promise.all([...pools.values()].map((p) => p.end({ timeout: 5 })));
  pools.clear();
}
