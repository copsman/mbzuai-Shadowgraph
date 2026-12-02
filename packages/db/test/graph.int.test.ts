import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createSql,
  expandNodes,
  findPaths,
  identityFeedback,
  migrate,
  nodeInfo,
  reviewQueue,
  saveIdentityFeedback,
  subgraph,
  type Sql,
} from "../src";

// Link-analysis workspace queries on a small hand-built graph, inside a rolled-back transaction:
//   f1 —authored_by→ smith(p1) ~same identity~ jsmith(p2) ←authored_by— f2 —created_with→ acrobat
//   f3 —created_with→ acrobat ; f3 —created_with→ word (generic)
const url =
  process.env.TEST_DATABASE_URL ??
  "postgres://shadowgraph:shadowgraph@localhost:54329/shadowgraph_test";
let sql: Sql;
class Rollback extends Error {}

async function withGraph(fn: (tx: Sql, ids: Record<string, number>) => Promise<void>) {
  await sql
    .begin(async (tx) => {
      const t = tx as unknown as Sql;
      await t`delete from identity_feedback`;
      await t`delete from identity_decisions`;
      await t`delete from flags`;
      await t`delete from edges`;
      await t`update persons set identity_id = null`;
      await t`delete from identities`;
      await t`delete from persons`;
      await t`delete from software`;
      await t`delete from files`;
      const f = await t<{ id: number }[]>`
        insert into files (source_path, file_name, sha256, title, extract_ok, created_at, file_type) values
          ('g/1', 'one.pdf', ${"1".repeat(64)}, 'Water report', true, '2004-01-01', 'PDF'),
          ('g/2', 'two.doc', ${"2".repeat(64)}, 'Budget', true, '2005-01-01', 'DOC'),
          ('g/3', 'three.doc', ${"3".repeat(64)}, null, true, null, 'DOC')
        returning id::int`;
      const [ident] = await t<
        { id: number }[]
      >`insert into identities (display_name) values ('John Smith') returning id::int`;
      const p = await t<{ id: number }[]>`
        insert into persons (name_norm, display_name, identity_id, file_count) values
          ('smith john', 'Smith, John', ${ident!.id}, 1), ('jsmith', 'jsmith', ${ident!.id}, 1), ('doe jane', 'Jane Doe', null, 0)
        returning id::int`;
      const s = await t<{ id: number }[]>`
        insert into software (name_norm, display_name, is_generic) values ('acrobat', 'Acrobat', false), ('word', 'Word', true)
        returning id::int`;
      const ev = (field: string, value: string) => t.json({ fields: [{ field, value }] });
      await t`insert into edges (src_type, src_id, dst_type, dst_id, rule, generic, evidence) values
        ('file', ${f[0]!.id}, 'person', ${p[0]!.id}, 'authored_by', false, ${ev("author", "Smith, John")}),
        ('file', ${f[1]!.id}, 'person', ${p[1]!.id}, 'authored_by', false, ${ev("author", "jsmith")}),
        ('file', ${f[1]!.id}, 'software', ${s[0]!.id}, 'created_with', false, ${ev("software", "Acrobat")}),
        ('file', ${f[2]!.id}, 'software', ${s[0]!.id}, 'created_with', false, ${ev("software", "Acrobat")}),
        ('file', ${f[2]!.id}, 'software', ${s[1]!.id}, 'created_with', true, ${ev("software", "Word")})`;
      await t`insert into identity_decisions (person_a, person_b, source, decision, p_same) values
        (${p[0]!.id}, ${p[2]!.id}, 'jev-test', 'review', 0.52), (${p[0]!.id}, ${p[1]!.id}, 'jev-test', 'same', 0.95)`;
      await fn(t, {
        f1: f[0]!.id,
        f2: f[1]!.id,
        f3: f[2]!.id,
        p1: p[0]!.id,
        p2: p[1]!.id,
        p3: p[2]!.id,
        acrobat: s[0]!.id,
        word: s[1]!.id,
        ident: ident!.id,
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

describe("nodeInfo and expandNodes", () => {
  it("labels nodes with type-specific attributes", async () => {
    await withGraph(async (tx, id) => {
      const info = await nodeInfo(tx, [
        `file:${id.f1}`,
        `person:${id.p1}`,
        `software:${id.word}`,
        "bogus",
        "file:999999",
      ]);
      expect(info.get(`file:${id.f1}`)).toMatchObject({
        label: "Water report",
        kind: "PDF",
        created_at: expect.stringContaining("2004-01-01"),
      });
      expect(info.get(`person:${id.p1}`)).toMatchObject({
        label: "Smith, John",
        identity: id.ident,
      });
      expect(info.get(`software:${id.word}`)!.generic).toBe(true);
      expect(info.size).toBe(3);
    });
  });
  it("expands one hop, hides generic links by default and counts what was left out", async () => {
    await withGraph(async (tx, id) => {
      const g = await expandNodes(tx, [`file:${id.f3}`]);
      expect(g.edges.map((e) => e.target)).toEqual([`software:${id.acrobat}`]);
      const all = await expandNodes(tx, [`file:${id.f3}`], { includeGeneric: true });
      expect(all.edges).toHaveLength(2);
      const capped = await expandNodes(tx, [`software:${id.acrobat}`], { cap: 1 });
      expect(capped.edges).toHaveLength(1);
      expect(capped.more).toEqual({ [`software:${id.acrobat}`]: 1 });
    });
  });
  it("an identity expands to every spelling, joined by same-person links", async () => {
    await withGraph(async (tx, id) => {
      const g = await expandNodes(tx, [`identity:${id.ident}`]);
      expect(g.edges.find((e) => e.rule === "same_person")).toMatchObject({ edge_id: null });
      expect(g.nodes.map((n) => n.id)).toEqual(
        expect.arrayContaining([`file:${id.f1}`, `file:${id.f2}`]),
      );
    });
  });
});

describe("subgraph", () => {
  it("returns only the links among the given nodes, re-read from the database", async () => {
    await withGraph(async (tx, id) => {
      const g = await subgraph(tx, [
        `file:${id.f2}`,
        `person:${id.p1}`,
        `person:${id.p2}`,
        `software:${id.acrobat}`,
        "file:999999",
      ]);
      expect(g.nodes).toHaveLength(4);
      expect(g.edges.map((e) => e.rule).sort()).toEqual([
        "authored_by",
        "created_with",
        "same_person",
      ]);
      const generic = await subgraph(tx, [`file:${id.f3}`, `software:${id.word}`], {
        includeGeneric: true,
      });
      expect(generic.edges).toHaveLength(1);
      expect((await subgraph(tx, [`file:${id.f3}`, `software:${id.word}`])).edges).toHaveLength(0);
    });
  });
});

describe("findPaths", () => {
  it("connects two files through name variants of one person and shared software", async () => {
    await withGraph(async (tx, id) => {
      const r = await findPaths(tx, `file:${id.f1}`, `file:${id.f3}`, { maxHops: 5 });
      expect(r.hops).toBe(5);
      expect(r.paths[0]!.nodes.map((n) => n.id)).toEqual([
        `file:${id.f1}`,
        `person:${id.p1}`,
        `person:${id.p2}`,
        `file:${id.f2}`,
        `software:${id.acrobat}`,
        `file:${id.f3}`,
      ]);
      expect(r.paths[0]!.edges.map((e) => e.rule)).toEqual([
        "authored_by",
        "same_person",
        "authored_by",
        "created_with",
        "created_with",
      ]);
      expect(r.paths[0]!.edges[0]!.evidence).toEqual({
        fields: [{ field: "author", value: "Smith, John" }],
      });
    });
  });
  it("respects the hop limit and never routes through generic links unless asked", async () => {
    await withGraph(async (tx, id) => {
      expect((await findPaths(tx, `file:${id.f1}`, `file:${id.f3}`, { maxHops: 4 })).paths).toEqual(
        [],
      );
      expect((await findPaths(tx, `file:${id.f3}`, `software:${id.word}`)).paths).toEqual([]);
      expect(
        (await findPaths(tx, `file:${id.f3}`, `software:${id.word}`, { includeGeneric: true }))
          .hops,
      ).toBe(1);
      expect((await findPaths(tx, `identity:${id.ident}`, `file:${id.f2}`)).hops).toBe(1);
    });
  });
});

describe("identity review queue (US-19)", () => {
  it("lists review-band pairs until someone decides, then remembers the verdict by name", async () => {
    await withGraph(async (tx) => {
      const q = await reviewQueue(tx);
      expect(q.total).toBe(1);
      expect(q.items[0]).toMatchObject({
        a: { norm: "smith john" },
        b: { norm: "doe jane" },
        source: "jev-test",
      });
      await saveIdentityFeedback(tx, {
        a: "smith john",
        b: "doe jane",
        verdict: "different",
        user_ref: "e2e",
      });
      expect((await reviewQueue(tx)).total).toBe(0);
      await saveIdentityFeedback(tx, { a: "doe jane", b: "smith john", verdict: "same" }); // order-insensitive upsert
      expect(await identityFeedback(tx)).toEqual([
        { name_a: "doe jane", name_b: "smith john", verdict: "same" },
      ]);
      await expect(saveIdentityFeedback(tx, { a: "x", b: "x", verdict: "same" })).rejects.toThrow(
        /two different/,
      );
    });
  });
});
