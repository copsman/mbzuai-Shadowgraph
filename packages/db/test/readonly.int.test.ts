import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSql, migrate, readonlyExecutor, closeReadonly, type Sql } from "../src";

// Layer (d) of the NL-to-SQL defenses, tested WITHOUT the validator: even raw SQL sent as
// sg_readonly cannot write or read the base tables.
const admin =
  process.env.TEST_DATABASE_URL ??
  "postgres://shadowgraph:shadowgraph@localhost:54329/shadowgraph_test";
const ro =
  process.env.TEST_DATABASE_URL_READONLY ??
  "postgres://sg_readonly:sg-readonly-local@localhost:54329/shadowgraph_test";
let sql: Sql;

beforeAll(async () => {
  sql = createSql(admin);
  await migrate(sql);
  await sql`alter role sg_readonly password 'sg-readonly-local'`;
});
afterAll(async () => {
  await closeReadonly();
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
