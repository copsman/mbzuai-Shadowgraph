import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createSql,
  fileDetail,
  listIdentities,
  migrate,
  neighborhood,
  overviewStats,
  quickSearch,
  searchFiles,
  type Sql,
} from "../src";

// Read-side queries used by the redesigned UI (overview, ⌘K palette, people directory).
// Each test runs inside a transaction that is rolled back, so it neither needs nor disturbs other data.
const url =
  process.env.TEST_DATABASE_URL ??
  "postgres://shadowgraph:shadowgraph@localhost:54329/shadowgraph_test";
let sql: Sql;
class Rollback extends Error {}

async function withRows(fn: (tx: Sql) => Promise<void>) {
  await sql
    .begin(async (tx) => {
      const t = tx as unknown as Sql;
      await t`delete from flags`;
      await t`delete from edges`;
      await t`update persons set identity_id = null`;
      await t`delete from identities`;
      await t`delete from persons`;
      await t`delete from software`;
      await t`delete from files`;
      const ids = await t<{ id: number }[]>`
        insert into files (source_path, file_name, sha256, title, extract_ok, created_at, file_type) values
          ('t/1.pdf', 'water_report.pdf', ${"a".repeat(64)}, 'Annual Water Quality Report', true, '2004-03-01', 'PDF'),
          ('t/2.doc', 'budget_100%.doc', ${"b".repeat(64)}, 'Budget 100% final', true, '2004-06-01', 'DOC'),
          ('t/3.doc', 'memo.doc', ${"c".repeat(64)}, null, true, '1601-01-01', 'DOC'),
          ('t/4.bin', 'broken.bin', ${"d".repeat(64)}, 'Water broken', false, null, null)
        returning id::int`;
      const [smith, admin] = await t<{ id: number }[]>`
        insert into identities (display_name, member_count, file_count) values ('John Smith', 2, 5), ('Administrator', 1, 9)
        returning id::int`;
      await t`insert into persons (name_norm, display_name, file_count, identity_id, is_generic) values
        ('smith john', 'Smith, John', 3, ${smith!.id}, false), ('jsmith', 'jsmith', 2, ${smith!.id}, false),
        ('administrator', 'Administrator', 9, ${admin!.id}, true)`;
      await t`insert into software (name_norm, display_name, file_count, is_generic) values
        ('word 10', 'Microsoft Word 10', 900, true), ('acrobat distiller 5', 'Acrobat Distiller 5', 40, false)`;
      await t`insert into flags (file_id, rule, detail) values (${ids[0]!.id}, 'modified_before_created', '{}'),
        (${ids[1]!.id}, 'modified_before_created', '{}'), (${ids[2]!.id}, 'implausible_date', '{}')`;
      await fn(t);
      throw new Rollback();
    })
    .catch((e) => {
      if (!(e instanceof Rollback)) throw e;
    });
}

beforeAll(async () => {
  sql = createSql(url);
  await migrate(sql);
});
afterAll(async () => sql?.end({ timeout: 5 }));

describe("overviewStats", () => {
  it("counts plausible years, undated files, flags and non-generic top lists", async () => {
    await withRows(async (tx) => {
      const o = await overviewStats(tx);
      expect(o.years).toEqual([{ year: 2004, n: 2 }]);
      expect(o.undated).toBe(1); // 1601 is implausible; the unparsed file is not counted
      expect(o.flags).toEqual([
        { rule: "modified_before_created", n: 2 },
        { rule: "implausible_date", n: 1 },
      ]);
      expect(o.topIdentities.map((i) => i.display_name)).toEqual(["John Smith"]);
      expect(o.topSoftware.map((s) => s.display_name)).toEqual(["Acrobat Distiller 5"]);
      expect(o.flagged).toHaveLength(3);
    });
  });
});

describe("quickSearch (command palette)", () => {
  it("finds parsed files by title or name and people by any name variant", async () => {
    await withRows(async (tx) => {
      const r = await quickSearch(tx, "water");
      expect(r.files.map((f) => f.file_name)).toEqual(["water_report.pdf"]); // unparsed file excluded
      expect((await quickSearch(tx, "jsmith")).people.map((p) => p.display_name)).toEqual([
        "John Smith",
      ]);
    });
  });
  it("matches every word in any order, so a slightly different title still finds the file (regression)", async () => {
    await withRows(async (tx) => {
      // simulated users typed the leaked copy's title; the real title has words in between
      expect(
        (await quickSearch(tx, "Annual Quality Report")).files.map((f) => f.file_name),
      ).toEqual(["water_report.pdf"]);
      expect((await quickSearch(tx, "Report Water")).files.map((f) => f.file_name)).toEqual([
        "water_report.pdf",
      ]);
      expect((await quickSearch(tx, "Annual budget")).files).toEqual([]); // every word must occur
    });
  });
  it("treats LIKE wildcards literally and ignores very short input", async () => {
    await withRows(async (tx) => {
      expect((await quickSearch(tx, "100%")).files.map((f) => f.file_name)).toEqual([
        "budget_100%.doc",
      ]);
      expect((await quickSearch(tx, "%")).files).toEqual([]);
      expect(await quickSearch(tx, "_")).toEqual({ files: [], people: [] });
    });
  });
});

describe("listIdentities (people directory)", () => {
  it("hides generic identities by default and lists variants by frequency", async () => {
    await withRows(async (tx) => {
      const r = await listIdentities(tx, {});
      expect(r.total).toBe(1);
      expect(r.items[0]).toMatchObject({
        display_name: "John Smith",
        generic: false,
        variants: ["Smith, John", "jsmith"],
      });
      const all = await listIdentities(tx, { includeGeneric: true });
      expect(all.items.map((i) => i.display_name)).toEqual(["Administrator", "John Smith"]);
      expect(all.items[0]!.generic).toBe(true);
    });
  });
  it("filters by name or variant and pages", async () => {
    await withRows(async (tx) => {
      expect((await listIdentities(tx, { q: "jsmi" })).items).toHaveLength(1);
      expect((await listIdentities(tx, { q: "nobody" })).total).toBe(0);
      expect(
        (await listIdentities(tx, { includeGeneric: true, limit: 1, offset: 1 })).items[0]!
          .display_name,
      ).toBe("John Smith");
    });
  });
});

describe("searchFiles: creation-year range and implausible dates (#63)", () => {
  // adds two files dated after the collection (2015), one of them flagged, next to the 2004 and 1601 fixtures
  const withLateFiles = (fn: (tx: Sql) => Promise<void>) =>
    withRows(async (tx) => {
      const [late] = await tx<{ id: number }[]>`
        insert into files (source_path, file_name, sha256, title, extract_ok, created_at, file_type) values
          ('t/5.jpg', 'late.jpg', ${"e".repeat(64)}, 'Late photo', true, '2015-06-01T12:00:00Z', 'JPEG'),
          ('t/6.jpg', 'late2.jpg', ${"f".repeat(64)}, 'Late photo two', true, '2015-01-01T00:00:00Z', 'JPEG')
        returning id::int`;
      await tx`insert into flags (file_id, rule, detail) values (${late!.id}, 'date_after_collection', '{}')`;
      await fn(tx);
    });

  it("keeps the year bounds inclusive and counts only the range", async () => {
    await withLateFiles(async (tx) => {
      const r = await searchFiles(tx, { createdFrom: 2004, createdTo: 2004 });
      expect(r.total).toBe(2);
      expect(r.items.map((f) => f.file_name).sort()).toEqual([
        "budget_100%.doc",
        "water_report.pdf",
      ]);
      // 1 January 00:00 UTC belongs to its own year; 31 December of the year before does not
      const y2015 = await searchFiles(tx, { createdFrom: 2015, createdTo: 2015 });
      expect(y2015.items.map((f) => f.file_name).sort()).toEqual(["late.jpg", "late2.jpg"]);
      expect((await searchFiles(tx, { createdTo: 2014 })).total).toBe(3);
      expect((await searchFiles(tx, { createdFrom: 2005 })).total).toBe(2);
      expect(
        (await searchFiles(tx, { q: "water", createdFrom: 2004, createdTo: 2004 })).total,
      ).toBe(1);
    });
  });

  it("marks files flagged as dated after the collection and lists them after the others", async () => {
    await withLateFiles(async (tx) => {
      const { items } = await searchFiles(tx, {});
      const flagged = items.filter((f) => f.date_flag).map((f) => f.file_name);
      expect(flagged).toEqual(["late.jpg"]);
      // newest first, except that the flagged 2015 file comes after every unflagged file
      expect(items.map((f) => f.file_name)).toEqual([
        "late2.jpg",
        "budget_100%.doc",
        "water_report.pdf",
        "memo.doc",
        "late.jpg",
      ]);
    });
  });
});

// A start file linked to a person shared by many files, to a generic account, and to a duplicate. Used by the
// file page (fileDetail) and by /api/graph and the page graphs (neighborhood).
async function withGraph(
  fn: (
    tx: Sql,
    ids: { start: number; dup: number; smith: number; admin: number; identity: number },
  ) => Promise<void>,
) {
  await withRows(async (tx) => {
    const files = await tx<{ id: number }[]>`
      insert into files (source_path, file_name, sha256, title, extract_ok, created_at, file_type, size_bytes,
                         page_count, category, category_confidence, category_source)
      select 'g/' || n || '.doc', 'g' || n || '.doc', lpad(n::text, 64, '0'), 'Graph file ' || n, true,
             '2004-01-01'::timestamptz + n * interval '1 day', 'DOC', 1000 + n, n, 'report', 0.875, 'rules'
      from generate_series(1, 31) n order by n
      returning id::int`;
    const ids = files.map((f) => f.id);
    const start = ids[0]!;
    const dup = ids[1]!;
    const [identity] = await tx<{ id: number }[]>`
      insert into identities (display_name, member_count, file_count) values ('Graph Smith', 2, 31) returning id::int`;
    const [smith, , admin] = await tx<{ id: number }[]>`
      insert into persons (name_norm, display_name, file_count, identity_id, is_generic) values
        ('graph smith', 'Graph Smith', 31, ${identity!.id}, false),
        ('gsmith', 'gsmith', 0, ${identity!.id}, false),
        ('graph admin', 'Admin', 1, null, true)
      returning id::int`;
    // every file names Smith as its author; the start file also names the generic Admin account
    await tx`
      insert into edges (src_type, src_id, dst_type, dst_id, rule, generic, evidence)
      select 'file', f, 'person', ${smith!.id}, 'authored_by', false,
             jsonb_build_object('fields', jsonb_build_array(jsonb_build_object('file_id', f, 'field', 'author', 'value', 'Graph Smith')))
      from unnest(${ids}::bigint[]) f`;
    await tx`insert into edges (src_type, src_id, dst_type, dst_id, rule, generic, evidence) values
      ('file', ${start}, 'person', ${admin!.id}, 'last_modified_by', true, '{"fields": []}'),
      ('file', ${start}, 'file', ${dup}, 'duplicate_of', false, '{"fields": []}')`;
    await tx`insert into flags (file_id, rule, detail) values
      (${start}, 'modified_before_created', '{"gap_days": 3}'), (${start}, 'date_after_collection', '{}')`;
    await fn(tx, { start, dup, smith: smith!.id, admin: admin!.id, identity: identity!.id });
  });
}

describe("fileDetail (file page)", () => {
  it("returns typed rows: numbers for bigint columns, dates as Date, flags in rule order", async () => {
    await withGraph(async (tx, { start, dup, smith, admin }) => {
      const d = (await fileDetail(tx, start))!;
      expect(d.file).toMatchObject({
        id: start,
        file_name: "g1.doc",
        title: "Graph file 1",
        size_bytes: 1001,
        page_count: 1,
        extract_ok: true,
        category: "report",
        category_confidence: 0.875,
        sha256: "1".padStart(64, "0"),
      });
      expect(typeof d.file.id).toBe("number"); // select * returned int8 as a string
      expect(typeof d.file.size_bytes).toBe("number");
      expect(d.file.created_at).toBeInstanceOf(Date);
      expect(d.file).not.toHaveProperty("raw");
      expect(d.flags).toEqual([
        { rule: "date_after_collection", detail: {} },
        { rule: "modified_before_created", detail: { gap_days: 3 } },
      ]);
      expect(d.connections.map((c) => [c.rule, c.other_type, c.other_id, c.generic])).toEqual([
        ["authored_by", "person", smith, false],
        ["duplicate_of", "file", dup, false],
        ["last_modified_by", "person", admin, true],
      ]);
      expect(await fileDetail(tx, -1)).toBeNull();
    });
  });
});

describe("neighborhood (/api/graph and the page graphs)", () => {
  it("hides generic links by default", async () => {
    await withGraph(async (tx, { start, admin }) => {
      const g = await neighborhood(tx, { type: "file", id: start });
      expect(g.edges.length).toBeGreaterThan(0);
      expect(g.edges.every((e) => !e.generic)).toBe(true);
      expect(g.nodes.map((n) => n.id)).not.toContain(`person:${admin}`);
      expect(g.nodes.find((n) => n.id === `file:${start}`)).toMatchObject({
        type: "file",
        label: "Graph file 1",
        ref: start,
      });
    });
  });

  it("shows generic links and their nodes with includeGeneric", async () => {
    await withGraph(async (tx, { start, admin }) => {
      const g = await neighborhood(tx, { type: "file", id: start }, { includeGeneric: true });
      expect(g.edges).toContainEqual(
        expect.objectContaining({
          source: `file:${start}`,
          target: `person:${admin}`,
          rule: "last_modified_by",
          generic: true,
        }),
      );
      expect(g.nodes.find((n) => n.id === `person:${admin}`)).toMatchObject({ generic: true });
    });
  });

  it("caps the files drawn around a popular hub at perHub", async () => {
    await withGraph(async (tx, { start, smith }) => {
      const intoSmith = async (perHub?: number) =>
        (await neighborhood(tx, { type: "file", id: start }, { perHub })).edges.filter(
          (e) => e.target === `person:${smith}`,
        ).length;
      // 31 files name Smith: the start file's own link plus at most perHub more
      expect(await intoSmith(5)).toBeLessThanOrEqual(6);
      expect(await intoSmith(5)).toBeGreaterThanOrEqual(5);
      const byDefault = await intoSmith();
      expect(byDefault).toBeLessThanOrEqual(13);
      expect(byDefault).toBeGreaterThan(6);
    });
  });

  it("starts an identity from all its name variants, joined by same-person links", async () => {
    await withGraph(async (tx, { identity, smith }) => {
      const g = await neighborhood(tx, { type: "identity", id: identity });
      const persons = g.nodes.filter((n) => n.type === "person").map((n) => n.label);
      expect(persons).toEqual(expect.arrayContaining(["Graph Smith", "gsmith"]));
      expect(g.edges.filter((e) => e.rule === "same_person")).toEqual([
        expect.objectContaining({ edge_id: null, generic: false }),
      ]);
      // a person drawn from its identity brings its files, capped like any hub
      const files = g.edges.filter((e) => e.target === `person:${smith}`).length;
      expect(files).toBeGreaterThan(0);
      expect(files).toBeLessThanOrEqual(24);
    });
  });
});
