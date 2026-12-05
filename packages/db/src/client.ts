import postgres from "postgres";
import { loadDbConfig } from "./config";

export type Sql = postgres.Sql;
/** An open transaction (the argument of `sql.begin`). */
export type Tx = postgres.TransactionSql;
/** A connection pool or an open transaction: queries that take one run in either. */
export type Queryable = Sql | Tx;

let shared: Sql | undefined;

/**
 * Shared connection pool for DATABASE_URL: the schema owner for the worker and local runs; on the hosted app the
 * `sg_app` role (row-level security applies, no schema changes). Model-generated SQL uses `readonlyExecutor` instead.
 */
export function getSql(url = loadDbConfig().DATABASE_URL): Sql {
  if (!shared) {
    shared = postgres(url, {
      max: Number(process.env.DB_POOL_MAX ?? 5),
      idle_timeout: 20,
      connect_timeout: 10,
      prepare: false, // required by transaction-mode poolers (Supabase/pgbouncer)
      onnotice: () => {},
    });
  }
  return shared;
}

export function createSql(url: string, max = 2): Sql {
  return postgres(url, {
    max,
    idle_timeout: 10,
    connect_timeout: 10,
    prepare: false,
    onnotice: () => {},
  });
}

export async function closeSql(): Promise<void> {
  if (shared) {
    await shared.end({ timeout: 5 });
    shared = undefined;
  }
}
