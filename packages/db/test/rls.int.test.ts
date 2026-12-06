import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createCase,
  createSql,
  logAsk,
  logModelCall,
  logSearch,
  migrate,
  recordStudyEvent,
  saveExplanation,
  saveIdentityFeedback,
  type Sql,
} from "../src";

// Hosted security setup (migrations 003, 006 and 007): every table has row-level security, the web server's role
// sg_app is subject to it and has exactly one policy per table, it cannot truncate (which would bypass RLS), and it
// can write only what the web app writes (migration 007).
const admin =
  process.env.TEST_DATABASE_URL ??
  "postgres://shadowgraph:shadowgraph@localhost:54329/shadowgraph_test";
let sql: Sql;
class Rollback extends Error {}

beforeAll(async () => {
  sql = createSql(admin);
  await migrate(sql);
});
afterAll(async () => {
  await sql.end({ timeout: 5 });
});

/** Runs `fn` as sg_app inside a transaction that is always rolled back; `setup` runs first, as the owner. */
async function asApp(fn: (t: Sql) => Promise<void>, setup?: (t: Sql) => Promise<void>) {
  await sql
    .begin(async (tx) => {
      const t = tx as unknown as Sql;
      await setup?.(t);
      await t`set local role sg_app`;
      await fn(t);
      throw new Rollback();
    })
    .catch((e) => {
      if (!(e instanceof Rollback)) throw e;
    });
}

/**
 * What the web server writes (migration 007): INSERT on these tables and UPDATE of exactly these columns (the
 * upserts and `update` statements in @sg/db). Every other table is read-only for sg_app, and nothing is deleted.
 */
const APP_WRITES: Record<string, { insert: boolean; update: string[] }> = {
  ask_log: { insert: true, update: [] },
  cases: { insert: true, update: [] },
  edges: { insert: false, update: ["explanation", "explanation_source"] },
  identity_feedback: { insert: true, update: ["created_at", "note", "user_ref", "verdict"] },
  llm_calls: { insert: true, update: [] },
  search_log: { insert: true, update: [] },
  study_events: { insert: true, update: ["answer", "condition", "finished_at", "started_at"] },
  sus_responses: { insert: true, update: ["answers", "score"] },
};

/** The @sg/db functions the web app writes with (directly, or through @sg/ai's model call log). */
const WEB_WRITERS = [
  "createCase",
  "logAsk",
  "logModelCall",
  "logSearch",
  "recordStudyEvent",
  "saveExplanation",
  "saveIdentityFeedback",
];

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
    await asApp(async (t) => {
      const [files] = await t<{ n: number }[]>`select count(*)::int as n from files`;
      expect(files!.n).toBeGreaterThanOrEqual(0);
      const [row] = await t<{ id: string }[]>`
        insert into search_log (query, filters, result_count, latency_ms) values ('rls test', '{}', 0, 1)
        returning id::text as id`;
      expect(row!.id).toBeTruthy();
    });
  });
});

describe("sg_app has only the writes the web app makes (migration 007)", () => {
  it("can read every table but write only the web app's tables and columns", async () => {
    const rows = await sql<
      {
        table: string;
        select: boolean;
        insert: boolean;
        update: string[];
        delete: boolean;
        truncate: boolean;
        references: boolean;
        trigger: boolean;
        policy: string;
      }[]
    >`
      select c.relname as table,
             has_table_privilege('sg_app', c.oid, 'select') as select,
             has_table_privilege('sg_app', c.oid, 'insert') as insert,
             coalesce((select array_agg(a.attname::text order by a.attname) from pg_attribute a
                        where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
                          and has_column_privilege('sg_app', c.oid, a.attnum, 'update')), '{}') as update,
             has_table_privilege('sg_app', c.oid, 'delete') as delete,
             has_table_privilege('sg_app', c.oid, 'truncate') as truncate,
             has_table_privilege('sg_app', c.oid, 'references') as references,
             has_table_privilege('sg_app', c.oid, 'trigger') as trigger,
             (select string_agg(p.cmd, ',') from pg_policies p
               where p.schemaname = 'public' and p.tablename = c.relname and 'sg_app' = any(p.roles)) as policy
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' order by 1`;
    expect(rows.length).toBeGreaterThanOrEqual(17);
    const expected = rows.map(({ table }) => ({
      table,
      select: true,
      insert: APP_WRITES[table]?.insert ?? false,
      update: APP_WRITES[table]?.update ?? [],
      delete: false,
      truncate: false,
      references: false,
      trigger: false,
      // RLS agrees with the grants: a write policy only where the web app writes
      policy: APP_WRITES[table] ? "ALL" : "SELECT",
    }));
    expect(rows).toEqual(expected);
  });

  it("can only read the query views and use only the sequences of the tables it inserts into", async () => {
    const views = await sql<{ view: string; select: boolean; write: boolean }[]>`
      select c.relname as view, has_table_privilege('sg_app', c.oid, 'select') as select,
             has_table_privilege('sg_app', c.oid, 'insert,update,delete,truncate') as write
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'v' order by 1`;
    expect(views.map((v) => v.view)).toEqual(
      expect.arrayContaining(["v_file_links", "v_file_people", "v_files", "v_flags", "v_people"]),
    );
    expect(views.filter((v) => !v.select || v.write)).toEqual([]);

    const seqs = await sql<{ seq: string; usage: boolean; update: boolean }[]>`
      select c.relname as seq, has_sequence_privilege('sg_app', c.oid, 'usage') as usage,
             has_sequence_privilege('sg_app', c.oid, 'update') as update
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'S' order by 1`;
    expect(seqs.filter((s) => s.update)).toEqual([]);
    expect(seqs.filter((s) => s.usage).map((s) => s.seq)).toEqual(
      Object.entries(APP_WRITES)
        .filter(([, w]) => w.insert)
        .map(([table]) => `${table}_id_seq`)
        .sort(),
    );
  });

  it.each([
    [
      "insert into files",
      `insert into files (source_path, file_name, sha256, extract_ok) values ('x', 'x', 'x', true)`,
    ],
    ["update files", `update files set title = 'x' where id = -1`],
    ["delete from files", `delete from files where id = -1`],
    [
      "insert into edges",
      `insert into edges (src_type, src_id, dst_type, dst_id, rule, evidence) values ('file', -1, 'file', -2, 'x', '{}')`,
    ],
    ["update edges.rule", `update edges set rule = 'x' where id = -1`],
    ["update edges.evidence", `update edges set evidence = '{}' where id = -1`],
    ["delete from edges", `delete from edges where id = -1`],
    ["update persons", `update persons set identity_id = null where id = -1`],
    ["delete from identities", `delete from identities where id = -1`],
    ["insert into flags", `insert into flags (file_id, rule) values (-1, 'x')`],
    ["update identity_decisions", `update identity_decisions set decision = 'same' where id = -1`],
    ["insert into pipeline_runs", `insert into pipeline_runs (stage) values ('x')`],
    ["delete from cases", `delete from cases where id = -1`],
    ["update cases", `update cases set title = 'x' where id = -1`],
    ["delete from search_log", `delete from search_log where id = -1`],
    ["update ask_log", `update ask_log set outcome = 'x' where id = -1`],
    ["update llm_calls", `update llm_calls set error = null where id = -1`],
    [
      "update study_events.participant_code",
      `update study_events set participant_code = 'x' where id = -1`,
    ],
    [
      "update sus_responses.participant_code",
      `update sus_responses set participant_code = 'x' where id = -1`,
    ],
    ["update identity_feedback.name_a", `update identity_feedback set name_a = 'x' where id = -1`],
    ["delete from identity_feedback", `delete from identity_feedback where id = -1`],
    ["insert into schema_migrations", `insert into schema_migrations (name) values ('x')`],
    ["truncate search_log", `truncate search_log`],
    ["update through the view v_flags", `update v_flags set flag = 'x' where file_id = -1`],
  ])("refuses %s as sg_app", async (_name, statement) => {
    await expect(asApp((t) => t.unsafe(statement).then(() => undefined))).rejects.toMatchObject({
      code: "42501", // insufficient_privilege
    });
  });

  it("lets every web write path run as sg_app", async () => {
    let edgeId = 0;
    await asApp(
      async (t) => {
        // link explanation cache (GET /api/edges/:id)
        await saveExplanation(t, edgeId, "rls write path", "template");
        // search page and Ask logs
        await logSearch(t, {
          user_ref: "rls",
          query: "rls write path",
          filters: {},
          result_count: 0,
          latency_ms: 1,
        });
        await logAsk(t, {
          user_ref: "rls",
          question: "rls write path",
          outcome: "answered",
          blocked_layer: null,
          sql: "select 1",
          row_count: 1,
          latency_ms: 1,
          error: null,
        });
        // model call log (@sg/ai CallLog, which swallows a failed insert, so test the insert itself)
        await logModelCall(t, {
          provider: "openai",
          model: "rls-test",
          task: "rls write path",
          prompt_version: "v0",
          cache_hit: true,
          latency_ms: 1,
          input_tokens: null,
          output_tokens: null,
          cost_usd: 0,
          error: null,
        });
        // saved investigation (POST /api/cases)
        const caseId = await createCase(t, {
          scenario: "leak",
          title: "rls write path",
          inputs: {},
          results: {},
          summary: null,
          notes: null,
          created_by: "rls",
        });
        // identity review (POST /api/identity-feedback): the second call takes the upsert's update path
        const first = await saveIdentityFeedback(t, {
          a: "rls test b",
          b: "rls test a",
          verdict: "same",
          user_ref: "rls",
        });
        const again = await saveIdentityFeedback(t, {
          a: "rls test a",
          b: "rls test b",
          verdict: "different",
          note: "changed",
        });
        expect(again).toBe(first);
        // user study (POST /api/study): start, finish, restart (upsert), and the SUS questionnaire twice (upsert)
        const study = { participant: "P-rls", task: "A1" };
        await recordStudyEvent(t, { type: "start", condition: "shadowgraph", set: "A", ...study });
        await recordStudyEvent(t, { type: "finish", answer: "42", ...study });
        await recordStudyEvent(t, { type: "start", condition: "spreadsheet", set: "A", ...study });
        await recordStudyEvent(t, { type: "finish", answer: "43", ...study });
        const sus = { type: "sus", participant: "P-rls", condition: "shadowgraph" } as const;
        await recordStudyEvent(t, { ...sus, answers: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3] });
        await recordStudyEvent(t, { ...sus, answers: [5, 1, 5, 1, 5, 1, 5, 1, 5, 1] });

        // the writes landed (read back as sg_app)
        const [edge] = await t<{ explanation: string; explanation_source: string }[]>`
          select explanation, explanation_source from edges where id = ${edgeId}`;
        expect(edge).toEqual({ explanation: "rls write path", explanation_source: "template" });
        const [logs] = await t<{ search: number; ask: number; llm: number; cases: number }[]>`
          select (select count(*)::int from search_log where query = 'rls write path') as search,
                 (select count(*)::int from ask_log where question = 'rls write path') as ask,
                 (select count(*)::int from llm_calls where task = 'rls write path') as llm,
                 (select count(*)::int from cases where id = ${caseId}) as cases`;
        expect(logs).toEqual({ search: 1, ask: 1, llm: 1, cases: 1 });
        const [feedback] = await t<{ verdict: string; note: string | null }[]>`
          select verdict, note from identity_feedback where name_a = 'rls test a' and name_b = 'rls test b'`;
        expect(feedback).toEqual({ verdict: "different", note: "changed" });
        const [task] = await t<{ condition: string; answer: string; finished: boolean }[]>`
          select condition, answer, finished_at is not null as finished from study_events
          where participant_code = 'P-rls' and task_id = 'A1'`;
        expect(task).toEqual({ condition: "spreadsheet", answer: "43", finished: true });
        const [score] = await t<{ score: number }[]>`
          select score from sus_responses where participant_code = 'P-rls' and condition = 'shadowgraph'`;
        expect(score!.score).toBe(100);
      },
      async (t) => {
        // an edge to explain; the worker writes edges as the owner
        const [e] = await t<{ id: number }[]>`
          insert into edges (src_type, src_id, dst_type, dst_id, rule, evidence)
          values ('file', -1, 'file', -2, 'rls_test', '{}') returning id::int`;
        edgeId = e!.id;
      },
    );
  });

  it("covers every @sg/db write function the web app imports", () => {
    // The test above is what protects production from a missing grant, so it must call every write path. A new
    // write function imported by the web app (or by @sg/ai, which the web app uses) fails here until it is added
    // to WEB_WRITERS, to the test above and, if it writes a new table or column, to migration 007's successor.
    const root = fileURLToPath(new URL("../../..", import.meta.url));
    const sources = (dir: string): string[] =>
      readdirSync(path.join(root, dir), { recursive: true, encoding: "utf8" })
        .filter((f) => /\.tsx?$/.test(f))
        .map((f) => readFileSync(path.join(root, dir, f), "utf8"));
    const writers = new Set<string>();
    for (const text of sources("packages/db/src"))
      for (const chunk of text.split(/(?=^export (?:async )?function )/m)) {
        const name = /^export (?:async )?function (\w+)/.exec(chunk)?.[1];
        if (name && /\b(insert\s+into|update\s+\w+\s+set|delete\s+from|truncate)\b/i.test(chunk))
          writers.add(name);
      }
    const imported = new Set<string>();
    for (const text of [...sources("apps/web/src"), ...sources("packages/ai/src")])
      for (const m of text.matchAll(/import\s+\{([^}]*)\}\s+from\s+"@sg\/db(?:\/[\w-]+)?"/g))
        for (const spec of m[1]!.split(","))
          imported.add(
            spec
              .replace(/^\s*type\s+/, "")
              .split(/\s+as\s+/)[0]!
              .trim(),
          );
    expect(writers.size).toBeGreaterThan(WEB_WRITERS.length); // the worker's writers are found too
    expect([...writers].filter((w) => imported.has(w)).sort()).toEqual(WEB_WRITERS);
  });
});
