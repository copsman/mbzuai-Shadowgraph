import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ExifTool } from "exiftool-vendored";
import type { FileRecord } from "@sg/core";
import { createSql, migrate, type Sql } from "@sg/db";
import { extractDir } from "../src/commands/extract";
import { loadRecords } from "../src/commands/load";
import { buildGraph } from "../src/commands/link";

// Integration test over real files with known metadata (fixtures/files, see scripts/make-fixtures.sh)
// and a real PostgreSQL database (TEST_DATABASE_URL; CI provides a service container).
const FIXTURES = path.resolve(__dirname, "../../../fixtures/files");
const url =
  process.env.TEST_DATABASE_URL ??
  "postgres://shadowgraph:shadowgraph@localhost:54329/shadowgraph_test";

let sql: Sql;
let records: FileRecord[];
const byName = (n: string) => records.find((r) => r.file_name === n)!;

beforeAll(async () => {
  const et = new ExifTool({ maxProcs: 2 });
  try {
    records = await extractDir(et, FIXTURES, "fixtures", 4);
  } finally {
    await et.end();
  }
  sql = createSql(url);
  await migrate(sql);
  await loadRecords(sql, records, null);
});
afterAll(async () => sql?.end({ timeout: 5 }));

describe("extraction (US-1)", () => {
  it("reads embedded metadata, not filesystem dates", () => {
    const a = byName("report_a.pdf");
    expect(a).toMatchObject({
      author: "Smith, John",
      title: "Annual Water Quality Report",
      file_type: "PDF",
      extract_ok: true,
    });
    expect(a.created_at).toBe("2005-03-01T10:00:00.000Z");
    expect(a.software).toBe("microsoft word");
    expect(a.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(byName("photo_1.jpg")).toMatchObject({
      camera_make: "Canon",
      camera_model: "Canon EOS 10D",
      author: "Mary Jones",
    });
  });
  it("records failures with a reason instead of crashing", () => {
    const u = byName("unknown.bin");
    expect(u.extract_ok).toBe(false);
    expect(u.extract_error).toMatch(/unknown file type/i);
  });
  it("detects exact duplicates by SHA-256", () => {
    expect(byName("report_a.pdf").sha256).toBe(byName("report_a_copy.pdf").sha256);
  });
});

describe("link engine (US-2, US-3, US-4)", () => {
  it("builds hub nodes, explained edges and flags", async () => {
    const counts = await buildGraph(sql);
    expect(counts.files).toBe(records.filter((r) => r.extract_ok).length);
    const edges = await sql<
      { rule: string; generic: boolean; evidence: { fields: unknown[] } }[]
    >`select rule, generic, evidence from edges`;
    expect(edges.every((e) => e.evidence.fields.length > 0)).toBe(true);
    const rules = edges.map((e) => e.rule);
    expect(rules).toContain("duplicate_of");
    expect(rules).toContain("captured_with");
    // photos 4 minutes apart on the same camera
    const near =
      await sql`select e.* from edges e join files a on a.id = e.src_id join files b on b.id = e.dst_id
      where e.rule = 'created_near' and a.file_name like 'photo_%' and b.file_name like 'photo_%'`;
    expect(near).toHaveLength(1);
    // "Administrator" is generic -> its edge is flagged and hidden by default
    const admin = await sql<
      { generic: boolean }[]
    >`select e.generic from edges e join persons p on p.id = e.dst_id
      where e.dst_type = 'person' and p.name_norm = 'administrator'`;
    expect(admin.map((x) => x.generic)).toEqual([true]);
    const flags = await sql<
      { rule: string }[]
    >`select f.rule from flags f join files x on x.id = f.file_id where x.file_name = 'bad_dates.pdf'`;
    expect(flags.map((f) => f.rule)).toContain("modified_before_created");
  });
  it("is idempotent: rebuilding gives the same graph", async () => {
    const before = await sql<{ n: number }[]>`select count(*)::int as n from edges`;
    await buildGraph(sql);
    const after = await sql<{ n: number }[]>`select count(*)::int as n from edges`;
    expect(after[0]!.n).toBe(before[0]!.n);
  });
});
