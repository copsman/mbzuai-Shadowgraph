import {
  describeFileContext,
  personCandidatePairs,
  type EdgeDraft,
  type FileRecord,
  type JsonObject,
  type JsonValue,
  type NodeType,
} from "@sg/core";
import type { Queryable, Sql } from "./client";

/**
 * SQL of the batch pipeline (`sg load → link → identities → categorize`; the worker only orchestrates). A stage
 * that replaces data does it in one transaction, so a failure part-way leaves the previous data in place.
 */

// ---- load -------------------------------------------------------------------------------------

/**
 * Replaces all graph data with the given records (idempotent full reload), in one transaction. Returns the
 * number of files written.
 */
export async function replaceFiles(
  sql: Sql,
  records: readonly FileRecord[],
  runId: number | null,
): Promise<number> {
  await sql.begin(async (tx) => {
    await tx`truncate edges, flags, identity_decisions, persons, identities, software, devices, files restart identity cascade`;
    const batch = 1000;
    for (let i = 0; i < records.length; i += batch) {
      const rows = records.slice(i, i + batch).map((r) => ({
        run_id: runId,
        source_path: r.source_path,
        file_name: r.file_name,
        ext: r.ext,
        file_type: r.file_type,
        mime_type: r.mime_type,
        size_bytes: r.size_bytes,
        sha256: r.sha256,
        title: r.title,
        subject: r.subject,
        author: r.author,
        last_modified_by: r.last_modified_by,
        company: r.company,
        creator_tool: r.creator_tool,
        producer: r.producer,
        software: r.software,
        camera_make: r.camera_make,
        camera_model: r.camera_model,
        page_count: r.page_count,
        revision: r.revision,
        word_count: r.word_count,
        created_at: r.created_at,
        modified_at: r.modified_at,
        extract_ok: r.extract_ok,
        extract_error: r.extract_error,
        // ExifTool tags kept verbatim; `sg extract` wrote them as JSON, so they are JSON values
        raw: tx.json(r.raw as JsonValue),
      }));
      await tx`insert into files ${tx(rows)}`;
    }
  });
  return records.length;
}

// ---- link -------------------------------------------------------------------------------------

/** A parsed file as the link engine reads it (`id` is a bigint, returned as text). */
export interface LinkInputFile {
  id: string;
  sha256: string;
  created_at: Date | null;
  modified_at: Date | null;
  author: string | null;
  last_modified_by: string | null;
  software: string | null;
  camera_make: string | null;
  camera_model: string | null;
}

/** The successfully parsed files, in id order. */
export async function linkInputFiles(sql: Queryable): Promise<LinkInputFile[]> {
  return sql<LinkInputFile[]>`
    select id, sha256, created_at, modified_at, author, last_modified_by, software, camera_make, camera_model
    from files where extract_ok order by id`;
}

export type PersonHub = {
  name_norm: string;
  display_name: string;
  variants: string[];
  is_generic: boolean;
  generic_reason: string | null;
  file_count: number;
};
export type SoftwareHub = {
  name_norm: string;
  display_name: string;
  is_generic: boolean;
  file_count: number;
};
export type DeviceHub = { make: string; model: string; file_count: number };
export type FlagRow = { file_id: number; rule: string; detail: JsonObject; source: string };

/** A graph built by `sg link`. Edges name their hubs by key: person name_norm, software name, "make|model". */
export interface GraphRows {
  persons: PersonHub[];
  software: SoftwareHub[];
  devices: DeviceHub[];
  edges: EdgeDraft[];
  flags: FlagRow[];
}

/**
 * Replaces the graph (hub nodes, edges with evidence, consistency flags; ADR-001..003) in one transaction.
 * Identity decisions and identities are cleared as well: they refer to the persons being replaced. If anything
 * fails (for example an edge names an unknown hub), the previous graph stays in place.
 */
export async function writeGraph(sql: Sql, g: GraphRows): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`truncate edges, flags, identity_decisions restart identity`;
    await tx`update persons set identity_id = null`;
    await tx`truncate persons, identities, software, devices restart identity cascade`;

    const personId = new Map<string, number>();
    for (let i = 0; i < g.persons.length; i += 1000) {
      const rows = await tx<{ id: string; name_norm: string; is_generic: boolean }[]>`
        insert into persons ${tx(g.persons.slice(i, i + 1000))} returning id, name_norm, is_generic`;
      for (const r of rows) personId.set(r.name_norm, Number(r.id));
    }
    const softwareId = new Map<string, number>();
    for (let i = 0; i < g.software.length; i += 1000) {
      const rows = await tx<{ id: string; name_norm: string; is_generic: boolean }[]>`
        insert into software ${tx(g.software.slice(i, i + 1000))} returning id, name_norm, is_generic`;
      for (const r of rows) softwareId.set(r.name_norm, Number(r.id));
    }
    const deviceId = new Map<string, number>();
    if (g.devices.length) {
      const rows = await tx<{ id: string; make: string; model: string }[]>`
        insert into devices ${tx(g.devices)}
        returning id, make, model`;
      for (const r of rows) deviceId.set(`${r.make}|${r.model}`, Number(r.id));
    }

    const idOf = (type: NodeType, key: string): number => {
      if (type === "file") return Number(key);
      const m = type === "person" ? personId : type === "software" ? softwareId : deviceId;
      const id = m.get(key);
      if (id === undefined) throw new Error(`unknown ${type} node ${key}`);
      return id;
    };
    const edgeRows = g.edges.map((d) => ({
      src_type: d.src_type,
      src_id: idOf(d.src_type, d.src_key),
      dst_type: d.dst_type,
      dst_id: idOf(d.dst_type, d.dst_key),
      rule: d.rule,
      generic: d.generic,
      evidence: tx.json(d.evidence),
      score: d.score ?? null,
    }));
    for (let i = 0; i < edgeRows.length; i += 2000)
      await tx`insert into edges ${tx(edgeRows.slice(i, i + 2000))} on conflict do nothing`;

    const flagRows = g.flags.map((f) => ({ ...f, detail: tx.json(f.detail) }));
    for (let i = 0; i < flagRows.length; i += 2000)
      await tx`insert into flags ${tx(flagRows.slice(i, i + 2000))}`;
  });
}

// ---- identities -------------------------------------------------------------------------------

/** Non-generic persons in id order: the values identity resolution compares. */
export async function nonGenericPersons(
  sql: Queryable,
): Promise<{ id: number; display_name: string }[]> {
  const rows = await sql<
    { id: string; display_name: string }[]
  >`select id, display_name from persons where not is_generic order by id`;
  return rows.map((p) => ({ id: Number(p.id), display_name: p.display_name }));
}

/** All candidate pairs produced by blocking over non-generic person values (ADR-004). */
export async function blockedPairs(sql: Queryable) {
  return personCandidatePairs(await nonGenericPersons(sql));
}

/** Short context strings for persons: title / organization / software / year of up to 3 of their files. */
export async function personContexts(
  sql: Queryable,
  ids: number[],
): Promise<Map<number, string[]>> {
  const rows = await sql<
    {
      person_id: string;
      title: string | null;
      company: string | null;
      software: string | null;
      year: number | null;
    }[]
  >`
    select person_id, title, company, software, year from (
      select e.dst_id as person_id, f.title, f.company, f.software, extract(year from f.created_at)::int as year,
             row_number() over (partition by e.dst_id order by f.id) as rn
      from edges e join files f on f.id = e.src_id
      where e.dst_type = 'person' and e.dst_id = any(${ids})
    ) t where rn <= 3`;
  const out = new Map<number, string[]>();
  for (const r of rows) {
    const list = out.get(Number(r.person_id)) ?? [];
    list.push(describeFileContext(r));
    out.set(Number(r.person_id), list);
  }
  return out;
}

/** A person as identity clustering needs it (`id` is a bigint, returned as text). */
export interface ClusterPerson {
  id: string;
  display_name: string;
  file_count: number;
  is_generic: boolean;
  name_norm: string;
}

/** Every person. Read before any identity is written, as `sg identities` always did. */
export async function personsForClustering(sql: Queryable): Promise<ClusterPerson[]> {
  return sql<
    ClusterPerson[]
  >`select id, display_name, file_count, is_generic, name_norm from persons`;
}

export type IdentityDecisionRow = {
  person_a: number;
  person_b: number;
  source: string;
  decision: "same" | "review" | "different";
  p_same: number;
  detail: JsonObject;
};

/** One resolved identity: its persons and what is shown for it. */
export type IdentityGroup = {
  members: number[];
  display_name: string;
  member_count: number;
  file_count: number;
};

/**
 * Saves one model's identity decisions and rebuilds every identity, in one transaction (ADR-004): the decisions
 * of `source` are replaced, persons are unassigned, and each group becomes an identity with its members. If
 * anything fails, the previous decisions and identities stay in place.
 */
export async function saveIdentities(
  sql: Sql,
  source: string,
  decisions: readonly IdentityDecisionRow[],
  groups: readonly IdentityGroup[],
): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`delete from identity_decisions where source = ${source}`;
    const rows = decisions.map((d) => ({ ...d, detail: tx.json(d.detail) }));
    for (let i = 0; i < rows.length; i += 1000)
      await tx`insert into identity_decisions ${tx(rows.slice(i, i + 1000))}`;

    await tx`update persons set identity_id = null`;
    await tx`delete from identities`;
    for (let i = 0; i < groups.length; i += 1000) {
      const chunk = groups.slice(i, i + 1000);
      const ids = await tx<
        { id: string }[]
      >`insert into identities ${tx(chunk.map(({ display_name, member_count, file_count }) => ({ display_name, member_count, file_count })))} returning id`;
      const assignments = chunk.flatMap((c, j) =>
        c.members.map((m) => ({ pid: m, iid: Number(ids[j]!.id) })),
      );
      await tx`update persons p set identity_id = v.iid::bigint from (select unnest(${assignments.map((a) => a.pid)}::bigint[]) as pid, unnest(${assignments.map((a) => a.iid)}::bigint[]) as iid) v where p.id = v.pid`;
    }
  });
}

// ---- categorize -------------------------------------------------------------------------------

/** A parsed file's metadata as categorization reads it (`id` is a bigint, returned as text). */
export interface CategorizeInputFile {
  id: string;
  file_type: string | null;
  title: string | null;
  subject: string | null;
  software: string | null;
  page_count: number | null;
  company: string | null;
}

/** The successfully parsed files, in id order. */
export async function filesToCategorize(sql: Queryable): Promise<CategorizeInputFile[]> {
  return sql<CategorizeInputFile[]>`
    select id, file_type, title, subject, software, page_count, company from files where extract_ok order by id`;
}

/** Writes the category of each file in one statement (atomic); `source` is the model id. */
export async function saveCategories(
  sql: Queryable,
  source: string,
  categories: readonly { id: number; category: string; confidence: number }[],
): Promise<void> {
  const ids = categories.map((c) => c.id);
  const cats = categories.map((c) => c.category);
  const confs = categories.map((c) => c.confidence);
  await sql`update files f set category = v.c, category_confidence = v.p, category_source = ${source}
    from (select unnest(${ids}::bigint[]) as id, unnest(${cats}::text[]) as c, unnest(${confs}::real[]) as p) v where f.id = v.id`;
}
