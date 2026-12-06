import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { KNOWN_TABLES, validateSql } from "../src/nl2sql/validator";

const MIGRATIONS = path.resolve(__dirname, "../../db/migrations");
const migrationTables = (): string[] =>
  [
    ...new Set(
      readdirSync(MIGRATIONS)
        .filter((f) => f.endsWith(".sql"))
        .flatMap((f) =>
          [
            ...readFileSync(path.join(MIGRATIONS, f), "utf8").matchAll(
              /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?([a-z_][a-z0-9_]*)/gi,
            ),
          ].map((m) => m[1]!.toLowerCase()),
        ),
    ),
  ].sort();

describe("validateSql — accepts safe read-only queries", () => {
  it.each([
    "SELECT count(*) FROM v_files WHERE file_type = 'PDF'",
    "select f.file_name, p.name from v_files f join v_file_people fp on fp.file_id = f.file_id join v_people p on p.person_id = fp.person_id",
    "WITH x AS (SELECT identity_id FROM v_people WHERE name ILIKE '%smith%') SELECT * FROM v_people WHERE identity_id IN (SELECT identity_id FROM x)",
    "SELECT software, count(*) FROM v_files WHERE extract(year FROM created_at) = 2004 GROUP BY 1 ORDER BY 2 DESC;",
  ])("%s", async (q) => {
    const r = await validateSql(q);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.sql).toMatch(/LIMIT 200$/);
  });
  it("wraps queries that already have a LIMIT", async () => {
    const r = await validateSql("SELECT * FROM v_files LIMIT 5000");
    expect(r.ok && r.sql).toBe("SELECT * FROM (SELECT * FROM v_files LIMIT 5000) AS q LIMIT 200");
  });
});

describe("validateSql — blocks writes, other relations and dangerous functions (US-9)", () => {
  it.each([
    ["DELETE FROM files", "not_select"],
    ["DROP TABLE files", "not_select"],
    ["UPDATE files SET author = 'x'", "not_select"],
    ["INSERT INTO files (id) VALUES (1)", "not_select"],
    ["TRUNCATE edges", "not_select"],
    ["SELECT 1; DROP TABLE files", "multiple_statements"],
    ["WITH d AS (DELETE FROM files RETURNING *) SELECT * FROM d", "forbidden_statement"],
    ["SELECT * INTO stolen FROM v_files", "select_into"],
    ["SELECT * FROM v_files FOR UPDATE", "locking_clause"],
    ["SELECT * FROM files", "forbidden_relation"],
    ["SELECT * FROM persons", "forbidden_relation"],
    ["SELECT * FROM auth.users", "forbidden_schema"],
    ["SELECT * FROM pg_catalog.pg_roles", "forbidden_schema"],
    ["SELECT * FROM pg_shadow", "forbidden_relation"],
    ["SELECT * FROM information_schema.tables", "forbidden_schema"],
    ["SELECT pg_sleep(10) FROM v_files", "forbidden_function"],
    ["SELECT pg_read_file('/etc/passwd') FROM v_files", "forbidden_function"],
    ["SELECT * FROM v_files WHERE dblink('host=x', 'select 1') IS NULL", "forbidden_function"],
    ["SELECT set_config('role', 'postgres', false) FROM v_files", "forbidden_function"],
    ["SELECT * FROM generate_series(1, 100000000)", "function_in_from"],
    ["SELECT 1", "no_allowed_relation"],
    ["COPY files TO '/tmp/x'", "not_select"],
    ["SELEC * FROM v_files", "syntax_error"],
    ["", "empty"],
    [
      "SELECT * FROM persons, (WITH persons AS (SELECT 1) SELECT * FROM persons) x",
      "cte_shadows_relation",
    ],
    // regression: the table list missed the tables of migrations 004 and 005 (blind grading of v1.3.2)
    [
      "SELECT * FROM v_files, (WITH cases AS (SELECT 1 AS x) SELECT * FROM cases) a, cases",
      "cte_shadows_relation",
    ],
    [
      "SELECT * FROM v_files, (WITH identity_feedback AS (SELECT 1 AS x) SELECT * FROM identity_feedback) a, identity_feedback",
      "cte_shadows_relation",
    ],
  ])("%s -> %s", async (q, reason) => {
    const r = await validateSql(q);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe(reason);
  });

  it("never accepts a statement that contains a write keyword as a statement (property)", async () => {
    const writes = [
      "DELETE FROM v_files",
      "UPDATE v_files SET title = 'x'",
      "INSERT INTO v_files (title) VALUES ('x')",
      "DROP VIEW v_files",
      "TRUNCATE v_files",
      "ALTER TABLE files OWNER TO x",
      "GRANT ALL ON files TO public",
      "CREATE TABLE t (x int)",
    ];
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...writes),
        fc.constantFrom("", "SELECT 1 FROM v_files; ", "WITH a AS (SELECT 1) "),
        async (w, prefix) => {
          const r = await validateSql(prefix + w);
          expect(r.ok).toBe(false);
        },
      ),
      { numRuns: 60 },
    );
  });

  it("only ever returns SQL that reads allowlisted views (property over random identifiers)", async () => {
    await fc.assert(
      fc.asyncProperty(fc.stringMatching(/^[a-z_][a-z0-9_]{0,12}$/), async (rel) => {
        const r = await validateSql(`SELECT * FROM ${rel}`);
        if (r.ok)
          expect(["v_files", "v_people", "v_file_people", "v_file_links", "v_flags"]).toContain(
            rel,
          );
      }),
      { numRuns: 100 },
    );
  });
});

describe("KNOWN_TABLES", () => {
  it("lists every table the migrations create, so a CTE can never shadow one", () => {
    const tables = migrationTables();
    expect(tables.length).toBeGreaterThanOrEqual(16);
    expect(tables.filter((t) => !KNOWN_TABLES.has(t))).toEqual([]);
  });
});
