import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSql, migrate, readonlyExecutor, closeReadonly, type Sql } from "../src";

// Layer (d) of the NL-to-SQL defenses, tested WITHOUT the validator: even raw SQL sent as
// sg_readonly cannot write or read the base tables.
const admin =
  process.env.TEST_DATABASE_URL ??
  "postgres://shadowgraph:shadowgraph@localhost:54329/shadowgraph_test";

/**
 * The sg_readonly role is cluster-wide, so its password is shared with the development database. The test logs in
 * with the password the environment already expects (CI's TEST_DATABASE_URL_READONLY, else SG_READONLY_PASSWORD
 * from .env, else the .env.example default) and restores the role's previous password afterwards, so running the
 * integration tests never breaks `pnpm eval:nl2sql` or the app.
 */
function readonlyPassword(): string {
  if (process.env.TEST_DATABASE_URL_READONLY)
    return decodeURIComponent(new URL(process.env.TEST_DATABASE_URL_READONLY).password);
  if (process.env.SG_READONLY_PASSWORD) return process.env.SG_READONLY_PASSWORD;
  const dotenv = existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : {};
  return dotenv.SG_READONLY_PASSWORD ?? "change-me";
}
const password = readonlyPassword();
const ro =
  process.env.TEST_DATABASE_URL_READONLY ??
  `postgres://sg_readonly:${encodeURIComponent(password)}@localhost:54329/shadowgraph_test`;
let sql: Sql;
const setPassword = (pw: string) =>
  sql.unsafe(`alter role sg_readonly password '${pw.replace(/'/g, "''")}'`);
/** the role's stored password hash before the test (null: no password; undefined: not readable) */
let previous: string | null | undefined;

beforeAll(async () => {
  sql = createSql(admin);
  await migrate(sql);
  const [row] = await sql<{ hash: string | null }[]>`
    select rolpassword as hash from pg_authid where rolname = 'sg_readonly'`.catch(() => []);
  previous = row ? row.hash : undefined;
  await setPassword(password);
});
afterAll(async () => {
  await closeReadonly();
  // a stored SCRAM hash can be set back as is; Postgres recognises it and does not hash it again
  if (previous === null) await sql`alter role sg_readonly password null`;
  else if (previous !== undefined) await setPassword(previous);
  await sql.end({ timeout: 5 });
});

describe("sg_readonly role", () => {
  const exec = () => readonlyExecutor(ro);
  it("can read the query views", async () => {
    await expect(exec()("select count(*) from v_files")).resolves.toHaveLength(1);
  });
  it.each([
    "delete from files",
    "update files set author = 'x'",
    "insert into ask_log (question, outcome) values ('x', 'y')",
    "drop table files",
    "select * from files",
    "select * from persons",
    "create table stolen (x int)",
  ])("is refused by the database: %s", async (q) => {
    await expect(exec()(q)).rejects.toThrow(
      /permission denied|read-only transaction|must be owner/i,
    );
  });
  it("is stopped by the statement timeout", async () => {
    await expect(exec()("select pg_sleep(5)")).rejects.toThrow(
      /statement timeout|canceling statement/i,
    );
  }, 20_000);
});
