import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSql, migrate, type Sql } from "../src";

// Hosted security setup (migrations 003 + 006): every table has row-level security, the web server's role sg_app
// is subject to it and has exactly one policy per table, and it cannot truncate (which would bypass RLS).
const admin =
  process.env.TEST_DATABASE_URL ??
  "postgres://shadowgraph:shadowgraph@localhost:54329/shadowgraph_test";
let sql: Sql;

beforeAll(async () => {
  sql = createSql(admin);
  await migrate(sql);
});
afterAll(async () => {
  await sql.end({ timeout: 5 });
});

describe("row-level security and the sg_app role", () => {
  it("enables RLS on every table and gives sg_app one policy per table", async () => {
    const rows = await sql<{ table: string; rls: boolean; policies: number }[]>`
      select c.relname as table, c.relrowsecurity as rls,
             (select count(*)::int from pg_policies p
               where p.schemaname = 'public' and p.tablename = c.relname and 'sg_app' = any(p.roles)) as policies
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' order by 1`;
    expect(rows.length).toBeGreaterThanOrEqual(17);
    expect(rows.filter((r) => !r.rls || r.policies !== 1)).toEqual([]);
  });

  it("does not let sg_app bypass RLS, own tables, truncate or change the migration record", async () => {
    const [role] = await sql<{ super: boolean; bypass: boolean }[]>`
      select rolsuper as super, rolbypassrls as bypass from pg_roles where rolname = 'sg_app'`;
    expect(role).toEqual({ super: false, bypass: false });
    const owned =
      await sql`select 1 from pg_tables where schemaname = 'public' and tableowner = 'sg_app'`;
    expect(owned).toHaveLength(0);
    const [priv] = await sql<{ truncate: boolean; migrate: boolean; read: boolean }[]>`
      select has_table_privilege('sg_app', 'public.files', 'truncate') as truncate,
             has_table_privilege('sg_app', 'public.schema_migrations', 'insert') as migrate,
             has_table_privilege('sg_app', 'public.files', 'select') as read`;
    expect(priv).toEqual({ truncate: false, migrate: false, read: true });
  });

  it("lets sg_app read and write through its policies", async () => {
    await sql
      .begin(async (tx) => {
        await tx`set local role sg_app`;
        const [files] = await tx<{ n: number }[]>`select count(*)::int as n from files`;
        expect(files!.n).toBeGreaterThanOrEqual(0);
        const [row] = await tx<{ id: string }[]>`
        insert into search_log (query, filters, result_count, latency_ms) values ('rls test', '{}', 0, 1)
        returning id::text as id`;
        expect(row!.id).toBeTruthy();
        throw new Rollback();
      })
      .catch((e) => {
        if (!(e instanceof Rollback)) throw e;
      });
  });
});

class Rollback extends Error {}
