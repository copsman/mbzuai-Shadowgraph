import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rankAuthors, traceLeak } from "@sg/core";
import {
  authorCandidates,
  authorTarget,
  createCase,
  createSql,
  footprint,
  getCase,
  leakCandidates,
  leakInputFromFile,
  listCases,
  migrate,
  peopleOnFiles,
  tamperingFiles,
  type Sql,
} from "../src";

// Scenario candidate queries on a small hand-built collection, inside a rolled-back transaction.
//   f1 "Annual Water Quality Report" by Smith (EPA, word 10), f2 = exact copy of f1 edited by jdoe,
//   f3 same session as f1 by Doe, f4 "Water quality report draft" by Smith, f5 unrelated (NASA) flagged.
const url =
  process.env.TEST_DATABASE_URL ??
  "postgres://shadowgraph:shadowgraph@localhost:54329/shadowgraph_test";
let sql: Sql;
class Rollback extends Error {}

type Ids = Record<"f1" | "f2" | "f3" | "f4" | "f5" | "smith" | "doe" | "other", number>;

async function withCollection(fn: (tx: Sql, id: Ids) => Promise<void>) {
  await sql
    .begin(async (tx) => {
      const t = tx as unknown as Sql;
      for (const table of ["cases", "identity_feedback", "identity_decisions", "flags", "edges"])
        await t.unsafe(`delete from ${table}`);
      await t`update persons set identity_id = null`;
      for (const table of ["identities", "persons", "software", "files"])
        await t.unsafe(`delete from ${table}`);
      const f = await t<{ id: number }[]>`
        insert into files (source_path, file_name, sha256, title, author, last_modified_by, company, software, created_at, extract_ok, file_type) values
          ('s/1', 'one.doc', ${"a".repeat(64)}, 'Annual Water Quality Report', 'Smith, John', null, 'EPA', 'microsoft word 10', '2004-03-01T10:00:00Z', true, 'DOC'),
          ('s/2', 'two.doc', ${"a".repeat(64)}, 'Annual Water Quality Report', 'Smith, John', 'jdoe', 'EPA', 'microsoft word 10', '2004-03-01T10:00:00Z', true, 'DOC'),
          ('s/3', 'three.doc', ${"c".repeat(64)}, 'Budget', 'Jane Doe', null, 'EPA', 'microsoft word 10', '2004-03-01T10:05:00Z', true, 'DOC'),
          ('s/4', 'four.doc', ${"d".repeat(64)}, 'Water quality report draft', 'J. Smith', null, 'EPA', 'microsoft word 10', '2003-01-01T00:00:00Z', true, 'DOC'),
          ('s/5', 'five.xls', ${"e".repeat(64)}, 'Telescope schedule', 'Ann Other', null, 'NASA', 'adobe photoshop 7', '1999-01-01T00:00:00Z', true, 'XLS')
        returning id::int`;
      const [smith, doe, other] = await t<
        { id: number }[]
      >`insert into identities (display_name) values ('John Smith'), ('Jane Doe'), ('Ann Other') returning id::int`;
      const p = await t<{ id: number }[]>`
        insert into persons (name_norm, display_name, identity_id, is_generic) values
          ('john smith', 'Smith, John', ${smith!.id}, false), ('j smith', 'J. Smith', ${smith!.id}, false),
          ('jdoe', 'jdoe', ${doe!.id}, false), ('jane doe', 'Jane Doe', ${doe!.id}, false), ('ann other', 'Ann Other', ${other!.id}, false)
        returning id::int`;
      const ev = t.json({ fields: [] });
      await t`insert into edges (src_type, src_id, dst_type, dst_id, rule, evidence) values
        ('file', ${f[0]!.id}, 'person', ${p[0]!.id}, 'authored_by', ${ev}), ('file', ${f[1]!.id}, 'person', ${p[0]!.id}, 'authored_by', ${ev}),
        ('file', ${f[1]!.id}, 'person', ${p[2]!.id}, 'last_modified_by', ${ev}), ('file', ${f[2]!.id}, 'person', ${p[3]!.id}, 'authored_by', ${ev}),
        ('file', ${f[3]!.id}, 'person', ${p[1]!.id}, 'authored_by', ${ev}), ('file', ${f[4]!.id}, 'person', ${p[4]!.id}, 'authored_by', ${ev}),
        ('file', ${f[0]!.id}, 'file', ${f[2]!.id}, 'created_near', ${ev})`;
      await t`insert into flags (file_id, rule) values (${f[4]!.id}, 'modified_before_created')`;
      await fn(t, {
        f1: f[0]!.id,
        f2: f[1]!.id,
        f3: f[2]!.id,
        f4: f[3]!.id,
        f5: f[4]!.id,
        smith: smith!.id,
        doe: doe!.id,
        other: other!.id,
      });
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

describe("leak trace candidates", () => {
  it("finds the exact copy, the similar title, the same session and names, but not unrelated files", async () => {
    await withCollection(async (tx, id) => {
      const input = (await leakInputFromFile(tx, id.f1))!;
      expect(input).toMatchObject({
        title: "Annual Water Quality Report",
        author: "Smith, John",
        sha256: "a".repeat(64),
      });
      const cands = await leakCandidates(tx, input, { excludeId: id.f1 });
      expect(cands.map((c) => c.id).sort()).toEqual([id.f2, id.f3, id.f4].sort());
      const r = traceLeak(
        input,
        cands,
        await peopleOnFiles(
          tx,
          cands.map((c) => c.id),
        ),
      );
      expect(r.sources[0]!.item.id).toBe(id.f2);
      expect(r.sources[0]!.evidence[0]!.kind).toBe("identical_content");
      expect(r.suspects.map((s) => s.item.name)).toEqual(["John Smith", "Jane Doe"]);
    });
  });
  it("works from metadata alone (a dropped file) and treats LIKE wildcards literally", async () => {
    await withCollection(async (tx, id) => {
      const cands = await leakCandidates(tx, {
        sha256: "A".repeat(64),
        title: "100% water_quality",
      });
      expect(cands.map((c) => c.id)).toEqual(expect.arrayContaining([id.f1, id.f2]));
      expect(await leakInputFromFile(tx, 999_999)).toBeNull();
    });
  });
});

describe("who wrote this", () => {
  it("gathers authored files that share organization, software, day or title words", async () => {
    await withCollection(async (tx, id) => {
      const target = (await authorTarget(tx, id.f3))!;
      const files = await authorCandidates(tx, target);
      expect(files.map((f) => f.file_id)).not.toContain(id.f3);
      expect(files.map((f) => f.file_id)).not.toContain(id.f5);
      const leads = rankAuthors(target, files);
      expect(leads[0]!.item.name).toBe("John Smith"); // same session (10:00 vs 10:05) and same org + software
    });
  });
});

describe("author candidates under the cap", () => {
  it("keeps the most relevant files when the cap is reached, not the lowest ids (regression)", async () => {
    await withCollection(async (tx, id) => {
      // f1–f4 share only the software; f5 (highest id) shares the organization and a title word
      const target = { title: "Telescope plan", company: "NASA", software: "Microsoft Word 10" };
      expect(
        (await authorCandidates(tx, { ...target, software: "adobe photoshop 7" })).length,
      ).toBe(1);
      const files = await authorCandidates(tx, target, 1);
      expect(files.map((f) => f.file_id)).toEqual([id.f5]);
      expect((await authorCandidates(tx, target)).length).toBe(5);
    });
  });
});

describe("footprint and tampering", () => {
  it("lists a person's files, collaborators by editing and by work session, and flags", async () => {
    await withCollection(async (tx, id) => {
      const fp = (await footprint(tx, id.smith))!;
      expect(fp.files.map((f) => f.id).sort()).toEqual([id.f1, id.f2, id.f4].sort());
      expect(fp.collab).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ identity_id: id.doe, kind: "they_edited", file_id: id.f2 }),
          expect.objectContaining({
            identity_id: id.doe,
            kind: "same_work_session",
            file_id: id.f3,
          }),
        ]),
      );
      expect(await footprint(tx, 999_999)).toBeNull();
    });
  });
  it("returns flagged, mismatched and many-version files, optionally per organization", async () => {
    await withCollection(async (tx, id) => {
      const all = await tamperingFiles(tx);
      expect(all.find((f) => f.id === id.f5)).toMatchObject({
        flags: ["modified_before_created"],
        software: "adobe photoshop 7",
      });
      expect(await tamperingFiles(tx, { company: "EPA" })).toEqual([]);
      expect((await tamperingFiles(tx, { identity: id.other })).map((f) => f.id)).toEqual([id.f5]);
    });
  });
});

describe("cases", () => {
  it("saves, lists and reads a case with its results snapshot", async () => {
    await withCollection(async (tx) => {
      const cid = await createCase(tx, {
        scenario: "leak",
        title: "Leak of the water report",
        inputs: { file_id: 1 },
        results: { sources: [{ score: 0.97 }] },
        summary: "s",
        notes: null,
        created_by: "e2e",
      });
      expect((await listCases(tx))[0]).toMatchObject({
        id: cid,
        scenario: "leak",
        created_by: "e2e",
      });
      expect(await getCase(tx, cid)).toMatchObject({
        title: "Leak of the water report",
        results: { sources: [{ score: 0.97 }] },
      });
      expect(await getCase(tx, 999_999)).toBeNull();
      await expect(
        createCase(tx, {
          scenario: "nope" as never,
          title: "x",
          inputs: {},
          results: {},
          summary: null,
          notes: null,
          created_by: null,
        }),
      ).rejects.toThrow();
    });
  });
});
