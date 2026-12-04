import { readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { susScore, type EdgeDraft, type FileRecord, type LinkRule, type NodeType } from "@sg/core";
import {
  blockedPairs,
  createSql,
  filesToCategorize,
  finishRun,
  healthCounts,
  hubRow,
  identityOfPerson,
  linkInputFiles,
  logModelCall,
  migrate,
  nonGenericPersons,
  personContexts,
  personsForClustering,
  recordStudyEvent,
  replaceFiles,
  sampleEdges,
  sampleFileMeta,
  sampleFiles,
  saveCategories,
  saveIdentities,
  startRun,
  writeGraph,
  type GraphRows,
  type IdentityDecisionRow,
  type IdentityGroup,
  type Sql,
  type Tx,
} from "../src";

// The pipeline's SQL (`sg load → link → identities → categorize`) on a tiny hand-built collection. The rebuilds
// replace whole tables in one transaction, so these tests write to the test database itself (each integration
// test file sets up its own rows); the study and call-log writes run inside a rolled-back transaction.
const url =
  process.env.TEST_DATABASE_URL ??
  "postgres://shadowgraph:shadowgraph@localhost:54329/shadowgraph_test";
let sql: Sql;
class Rollback extends Error {}

async function withRollback(fn: (tx: Tx) => Promise<void>) {
  await sql
    .begin(async (tx) => {
      await fn(tx);
      throw new Rollback();
    })
    .catch((err) => {
      if (!(err instanceof Rollback)) throw err;
    });
}

function record(i: number, over: Partial<FileRecord> = {}): FileRecord {
  return {
    source_path: `pipeline/${i}.doc`,
    file_name: `${i}.doc`,
    ext: "doc",
    file_type: "DOC",
    mime_type: "application/msword",
    size_bytes: 1000 + i,
    sha256: i.toString(16).padStart(64, "0"),
    title: null,
    subject: null,
    author: null,
    last_modified_by: null,
    company: null,
    creator_tool: null,
    producer: null,
    software: null,
    camera_make: null,
    camera_model: null,
    page_count: null,
    revision: null,
    word_count: null,
    created_at: null,
    modified_at: null,
    extract_ok: true,
    extract_error: null,
    raw: {},
    ...over,
  };
}

const records: FileRecord[] = [
  record(1, {
    title: "Annual Water Quality Report",
    author: "Smith, John",
    company: "EPA",
    software: "microsoft word 10",
    created_at: "2004-03-01T10:00:00.000Z",
    raw: { "FlashPix:Author": "Smith, John", "File:Pages": [1, 2], nested: { ok: true, n: null } },
  }),
  record(2, {
    title: "Budget",
    author: "J. Smith",
    software: "microsoft word 10",
    created_at: "2005-01-01T00:00:00.000Z",
  }),
  record(3, {
    file_type: "JPEG",
    author: "Administrator",
    camera_make: "Canon",
    camera_model: "Canon EOS 10D",
  }),
  record(4, { file_type: null, extract_ok: false, extract_error: "unknown file type" }),
];

/** Every table a rebuild touches, as plain rows in a stable order. */
async function snapshot() {
  const rows = async <T>(q: Promise<T[]>) => Array.from(await q);
  return {
    files: await rows(sql`select id::int, source_path, raw, category from files order by id`),
    persons: await rows(
      sql`select id::int, name_norm, display_name, is_generic, identity_id::int from persons order by id`,
    ),
    software: await rows(sql`select id::int, name_norm, is_generic from software order by id`),
    devices: await rows(sql`select id::int, make, model from devices order by id`),
    edges: await rows(
      sql`select src_type, src_id::int, dst_type, dst_id::int, rule, generic, evidence from edges order by id`,
    ),
    flags: await rows(sql`select file_id::int, rule, detail, source from flags order by id`),
    identities: await rows(
      sql`select id::int, display_name, member_count, file_count from identities order by id`,
    ),
    decisions: await rows(
      sql`select person_a::int, person_b::int, source, decision, p_same, detail from identity_decisions order by id`,
    ),
  };
}

function edge(
  file: string,
  dst_type: NodeType,
  dst_key: string,
  rule: LinkRule,
  generic = false,
): EdgeDraft {
  return {
    src_type: "file",
    src_key: file,
    dst_type,
    dst_key,
    rule,
    generic,
    evidence: { fields: [{ file_id: Number(file), field: rule, value: dst_key }] },
  };
}

let fileIds: string[] = [];
let graph: GraphRows;
const personId = async (norm: string) =>
  Number((await personsForClustering(sql)).find((p) => p.name_norm === norm)!.id);

beforeAll(async () => {
  sql = createSql(url);
  await migrate(sql);
});
afterAll(async () => sql?.end({ timeout: 5 }));

describe("sg load: replaceFiles", () => {
  it("writes every record, with its ExifTool tags as JSON", async () => {
    expect(await replaceFiles(sql, records, null)).toBe(4);
    const { files } = await snapshot();
    expect(files.map((f) => f.source_path)).toEqual(records.map((r) => r.source_path));
    expect(files[0]!.raw).toEqual(records[0]!.raw);
    expect(files[3]!.raw).toEqual({});
  });

  it("a reload that fails midway leaves the previous files in place", async () => {
    const before = await snapshot();
    // 1,001 records: the first batch of 1,000 is written, then the second repeats a source path.
    const many = Array.from({ length: 1001 }, (_, i) => record(100 + i));
    many[1000] = { ...many[1000]!, source_path: many[0]!.source_path };
    await expect(replaceFiles(sql, many, null)).rejects.toThrow(/duplicate key/);
    expect(await snapshot()).toEqual(before);
  });
});

describe("sg link: linkInputFiles and writeGraph", () => {
  it("reads the parsed files in id order", async () => {
    const files = await linkInputFiles(sql);
    expect(files.map((f) => f.author)).toEqual(["Smith, John", "J. Smith", "Administrator"]);
    expect(files[0]!.created_at).toEqual(new Date("2004-03-01T10:00:00.000Z"));
    expect(files[2]).toMatchObject({ camera_make: "Canon", camera_model: "Canon EOS 10D" });
    fileIds = files.map((f) => f.id);
  });

  it("writes hub nodes, edges with their evidence, and flags", async () => {
    const [f1, f2, f3] = fileIds as [string, string, string];
    graph = {
      persons: [
        {
          name_norm: "john smith",
          display_name: "Smith, John",
          variants: ["Smith, John"],
          is_generic: false,
          generic_reason: null,
          file_count: 1,
        },
        {
          name_norm: "j smith",
          display_name: "J. Smith",
          variants: ["J. Smith"],
          is_generic: false,
          generic_reason: null,
          file_count: 1,
        },
        {
          name_norm: "administrator",
          display_name: "Administrator",
          variants: ["Administrator"],
          is_generic: true,
          generic_reason: "role account",
          file_count: 1,
        },
      ],
      software: [
        {
          name_norm: "microsoft word 10",
          display_name: "microsoft word 10",
          is_generic: false,
          file_count: 2,
        },
      ],
      devices: [{ make: "Canon", model: "Canon EOS 10D", file_count: 1 }],
      edges: [
        edge(f1, "person", "john smith", "authored_by"),
        edge(f2, "person", "j smith", "authored_by"),
        edge(f3, "person", "administrator", "authored_by", true),
        edge(f1, "software", "microsoft word 10", "created_with"),
        edge(f2, "software", "microsoft word 10", "created_with"),
        edge(f3, "device", "Canon|Canon EOS 10D", "captured_with"),
      ],
      flags: [
        {
          file_id: Number(f2),
          rule: "modified_before_created",
          detail: { created: "2005-01-01", modified: "2004-12-31" },
          source: "rules",
        },
      ],
    };
    await writeGraph(sql, graph);
    const s = await snapshot();
    expect(s.persons.map((p) => [p.name_norm, p.is_generic])).toEqual([
      ["john smith", false],
      ["j smith", false],
      ["administrator", true],
    ]);
    expect(s.software).toHaveLength(1);
    expect(s.devices.map((d) => `${d.make}|${d.model}`)).toEqual(["Canon|Canon EOS 10D"]);
    const idOf = (type: string, key: string) =>
      type === "person"
        ? s.persons.find((p) => p.name_norm === key)!.id
        : type === "software"
          ? s.software[0]!.id
          : s.devices[0]!.id;
    expect(s.edges).toEqual(
      graph.edges.map((d) => ({
        src_type: "file",
        src_id: Number(d.src_key),
        dst_type: d.dst_type,
        dst_id: idOf(d.dst_type, d.dst_key),
        rule: d.rule,
        generic: d.generic,
        evidence: d.evidence,
      })),
    );
    expect(s.flags).toEqual(graph.flags);
  });

  it("a rebuild of the same graph gives the same rows", async () => {
    const before = await snapshot();
    await writeGraph(sql, graph);
    const after = await snapshot();
    const withoutIds = (x: typeof before) => ({
      persons: x.persons.map(({ id: _, ...p }) => p),
      edges: x.edges.length,
      flags: x.flags,
    });
    expect(withoutIds(after)).toEqual(withoutIds(before));
  });
});

describe("sg identities: blocking, contexts and saveIdentities", () => {
  it("blocks the non-generic person values and describes the files they appear in", async () => {
    const js = await personId("john smith");
    const jsm = await personId("j smith");
    expect(await nonGenericPersons(sql)).toEqual([
      { id: js, display_name: "Smith, John" },
      { id: jsm, display_name: "J. Smith" },
    ]);
    const pairs = await blockedPairs(sql);
    expect(pairs.map((p) => [p.a.id, p.a.value, p.b.id, p.b.value])).toEqual([
      [js, "Smith, John", jsm, "J. Smith"],
    ]);
    const ctx = await personContexts(sql, [js, jsm]);
    expect(ctx.get(js)).toEqual([
      'title "Annual Water Quality Report", organization EPA, software microsoft word 10, year 2004',
    ]);
    expect(ctx.get(jsm)).toEqual(['title "Budget", software microsoft word 10, year 2005']);
    expect((await personContexts(sql, [])).size).toBe(0);
  });

  it("saves decisions and identities, and replaces only the decisions of its own source", async () => {
    const js = await personId("john smith");
    const jsm = await personId("j smith");
    const adm = await personId("administrator");
    const groups: IdentityGroup[] = [
      { members: [js, jsm], display_name: "John Smith", member_count: 2, file_count: 2 },
      { members: [adm], display_name: "Administrator", member_count: 1, file_count: 1 },
    ];
    const decision = (source: string, why: string): IdentityDecisionRow => ({
      person_a: js,
      person_b: jsm,
      source,
      decision: "same",
      p_same: 0.875,
      detail: { why, probabilities: { same: 0.875, different: 0.125 } },
    });
    await saveIdentities(sql, "model-a", [decision("model-a", "first")], groups);
    await saveIdentities(sql, "model-b", [decision("model-b", "other model")], groups);
    await saveIdentities(sql, "model-a", [decision("model-a", "second")], groups);

    const s = await snapshot();
    expect(s.decisions.map((d) => [d.source, d.decision, d.p_same, d.detail.why])).toEqual([
      ["model-b", "same", 0.875, "other model"],
      ["model-a", "same", 0.875, "second"],
    ]);
    expect(s.identities.map((i) => [i.display_name, i.member_count, i.file_count])).toEqual([
      ["John Smith", 2, 2],
      ["Administrator", 1, 1],
    ]);
    const smith = s.identities[0]!.id;
    expect(await identityOfPerson(sql, js)).toBe(smith);
    expect(await identityOfPerson(sql, jsm)).toBe(smith);
    expect(await identityOfPerson(sql, adm)).toBe(s.identities[1]!.id);
    expect(await identityOfPerson(sql, 987654321)).toBeNull();
  });

  it("a save that fails midway leaves the previous decisions and identities in place", async () => {
    const js = await personId("john smith");
    const jsm = await personId("j smith");
    const before = await snapshot();
    const row: IdentityDecisionRow = {
      person_a: js,
      person_b: jsm,
      source: "model-a",
      decision: "different",
      p_same: 0.1,
      detail: {},
    };
    // fails after the old decisions are deleted and the new ones written: an identity without a name
    await expect(
      saveIdentities(
        sql,
        "model-a",
        [row],
        [
          { members: [js], display_name: "John Smith", member_count: 1, file_count: 1 },
          {
            members: [jsm],
            display_name: null as unknown as string,
            member_count: 1,
            file_count: 1,
          },
        ],
      ),
    ).rejects.toThrow(/null value/);
    expect(await snapshot()).toEqual(before);
    // fails while writing the decisions: one names a person that does not exist
    await expect(
      saveIdentities(sql, "model-a", [{ ...row, person_b: 987654321 }], []),
    ).rejects.toThrow(/foreign key/);
    expect(await snapshot()).toEqual(before);
  });

  it("personsForClustering returns every person", async () => {
    const persons = await personsForClustering(sql);
    expect(persons.map((p) => p.name_norm).sort()).toEqual([
      "administrator",
      "j smith",
      "john smith",
    ]);
    expect(persons.find((p) => p.name_norm === "administrator")).toMatchObject({
      display_name: "Administrator",
      file_count: 1,
      is_generic: true,
    });
  });
});

describe("a link rebuild that fails midway", () => {
  it("leaves the previous graph, decisions and identities in place", async () => {
    const before = await snapshot();
    expect(before.identities).toHaveLength(2);
    // fails in code after the hub nodes are written: an edge names a person that is not in the graph
    await expect(writeGraph(sql, { ...graph, persons: graph.persons.slice(0, 2) })).rejects.toThrow(
      "unknown person node administrator",
    );
    expect(await snapshot()).toEqual(before);
    // fails in the database after the hubs and edges are written: a flag on a file that does not exist
    await expect(
      writeGraph(sql, {
        ...graph,
        flags: [...graph.flags, { file_id: 987654321, rule: "x", detail: {}, source: "rules" }],
      }),
    ).rejects.toThrow(/foreign key/);
    expect(await snapshot()).toEqual(before);
  });

  it("while a successful rebuild clears the identities that referred to the old persons", async () => {
    await writeGraph(sql, graph);
    const s = await snapshot();
    expect(s.identities).toEqual([]);
    expect(s.decisions).toEqual([]);
    expect(s.persons.every((p) => p.identity_id === null)).toBe(true);
    expect(await identityOfPerson(sql, s.persons[0]!.id)).toBeNull();
  });
});

describe("sg categorize: filesToCategorize and saveCategories", () => {
  it("reads the parsed files and writes each category with its confidence and source", async () => {
    const files = await filesToCategorize(sql);
    expect(files.map((f) => f.id)).toEqual(fileIds);
    expect(files[0]).toMatchObject({
      title: "Annual Water Quality Report",
      company: "EPA",
      file_type: "DOC",
    });
    const [f1, f2] = fileIds.map(Number) as [number, number];
    await saveCategories(sql, "model-a", [
      { id: f1, category: "report", confidence: 0.75 },
      { id: f2, category: "dataset", confidence: 0.5 },
    ]);
    const rows = await sql<
      {
        category: string | null;
        category_confidence: number | null;
        category_source: string | null;
      }[]
    >`select category, category_confidence, category_source from files order by id`;
    expect(Array.from(rows)).toEqual([
      { category: "report", category_confidence: 0.75, category_source: "model-a" },
      { category: "dataset", category_confidence: 0.5, category_source: "model-a" },
      { category: null, category_confidence: null, category_source: null },
      { category: null, category_confidence: null, category_source: null },
    ]);
  });
});

describe("sg sample reads", () => {
  it("reads files, visible links, file metadata and hub rows", async () => {
    expect((await sampleFiles(sql)).map((f) => f.author)).toEqual([
      "Smith, John",
      "J. Smith",
      "Administrator",
    ]);
    const edges = await sampleEdges(sql);
    expect(edges.map((e) => e.rule)).toEqual([
      "authored_by",
      "authored_by",
      "created_with",
      "created_with",
      "captured_with",
    ]);
    const meta = await sampleFileMeta(sql, Number(fileIds[0]));
    expect(meta).toMatchObject({
      title: "Annual Water Quality Report",
      author: "Smith, John",
      created_at: "2004-03-01T10:00:00.000Z",
    });
    expect((await sampleFileMeta(sql, Number(fileIds[2])))!.created_at).toBeNull();
    expect(await sampleFileMeta(sql, 987654321)).toBeNull();
    const s = await snapshot();
    expect(await hubRow(sql, "person", s.persons[0]!.id)).toMatchObject({
      display_name: "Smith, John",
    });
    expect(await hubRow(sql, "software", s.software[0]!.id)).toMatchObject({
      name_norm: "microsoft word 10",
    });
    expect(await hubRow(sql, "device", s.devices[0]!.id)).toMatchObject({ make: "Canon" });
    expect(await hubRow(sql, "person", 987654321)).toBeNull();
  });
});

describe("run records, health, study events and the model call log", () => {
  it("records a pipeline run with JSON parameters and counts", async () => {
    await withRollback(async (tx) => {
      const t = tx as unknown as Sql;
      const id = await startRun(t, "test-stage", {
        window: "10",
        nested: { list: [1, "a", null] },
      });
      await finishRun(t, id, "ok", { files: 3, seconds: 0.5 });
      const [run] = await tx<
        { stage: string; status: string; params: unknown; counts: unknown }[]
      >`select stage, status, params, counts from pipeline_runs where id = ${id}`;
      expect(run).toEqual({
        stage: "test-stage",
        status: "ok",
        params: { window: "10", nested: { list: [1, "a", null] } },
        counts: { files: 3, seconds: 0.5 },
      });
    });
  });

  it("counts files and applied migrations", async () => {
    const migrations = readdirSync(path.resolve(__dirname, "../migrations")).filter((f) =>
      f.endsWith(".sql"),
    ).length;
    expect(await healthCounts(sql)).toEqual({ files: 4, migrations });
  });

  it("records study events: a restarted task is cleared and a second questionnaire replaces the first", async () => {
    await withRollback(async (tx) => {
      const participant = "P98";
      await recordStudyEvent(tx, {
        type: "start",
        participant,
        condition: "shadowgraph",
        set: "A",
        task: "A1",
      });
      await recordStudyEvent(tx, { type: "finish", participant, task: "A1", answer: "John Smith" });
      const read = async () =>
        Array.from(
          await tx<
            { condition: string; task_set: string; finished: boolean; answer: string | null }[]
          >`select condition, task_set, finished_at is not null as finished, answer from study_events where participant_code = ${participant}`,
        );
      expect(await read()).toEqual([
        { condition: "shadowgraph", task_set: "A", finished: true, answer: "John Smith" },
      ]);
      await recordStudyEvent(tx, {
        type: "start",
        participant,
        condition: "spreadsheet",
        set: "A",
        task: "A1",
      });
      expect(await read()).toEqual([
        { condition: "spreadsheet", task_set: "A", finished: false, answer: null },
      ]);

      const first = [5, 1, 5, 1, 5, 1, 5, 1, 5, 1];
      const second = [3, 3, 3, 3, 3, 3, 3, 3, 3, 3];
      await recordStudyEvent(tx, {
        type: "sus",
        participant,
        condition: "shadowgraph",
        answers: first,
      });
      await recordStudyEvent(tx, {
        type: "sus",
        participant,
        condition: "shadowgraph",
        answers: second,
      });
      const sus = await tx<
        { answers: number[]; score: number }[]
      >`select answers, score from sus_responses where participant_code = ${participant}`;
      expect(Array.from(sus)).toEqual([{ answers: second, score: susScore(second) }]);
    });
  });

  it("logs a model call", async () => {
    await withRollback(async (tx) => {
      const task = "pipeline-int-test";
      await logModelCall(tx, {
        provider: "openai",
        model: "gpt-test",
        task,
        prompt_version: "v1",
        cache_hit: false,
        latency_ms: 12,
        input_tokens: 100,
        output_tokens: 20,
        cost_usd: 0.0012,
        error: null,
      });
      await logModelCall(tx, {
        provider: "typesafe",
        model: "jev-test",
        task,
        prompt_version: "v2",
        cache_hit: true,
        latency_ms: 0,
        input_tokens: null,
        output_tokens: null,
        cost_usd: null,
        error: "timeout",
      });
      const rows = await tx`
        select provider, model, prompt_version, cache_hit, latency_ms, input_tokens, output_tokens,
               cost_usd::float8 as cost_usd, error
        from llm_calls where task = ${task} order by id`;
      expect(Array.from(rows)).toEqual([
        {
          provider: "openai",
          model: "gpt-test",
          prompt_version: "v1",
          cache_hit: false,
          latency_ms: 12,
          input_tokens: 100,
          output_tokens: 20,
          cost_usd: 0.0012,
          error: null,
        },
        {
          provider: "typesafe",
          model: "jev-test",
          prompt_version: "v2",
          cache_hit: true,
          latency_ms: 0,
          input_tokens: null,
          output_tokens: null,
          cost_usd: null,
          error: "timeout",
        },
      ]);
    });
  });
});
