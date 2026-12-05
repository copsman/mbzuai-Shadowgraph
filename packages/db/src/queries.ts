import type { JsonObject } from "@sg/core";
import type { Queryable, Sql } from "./client";

/** Read-side queries shared by the web app and the evaluation scripts (one implementation, measured in eval:perf). */

export interface SearchParams {
  q?: string;
  category?: string;
  fileType?: string;
  hasAuthor?: boolean;
  /** creation year range, inclusive (UTC) */
  createdFrom?: number;
  createdTo?: number;
  limit?: number;
  offset?: number;
}

export interface FileListItem {
  id: number;
  author_identity_id?: number | null;
  file_name: string;
  file_type: string | null;
  title: string | null;
  author: string | null;
  company: string | null;
  software: string | null;
  created_at: Date | null;
  category: string | null;
  /** the file carries the `date_after_collection` flag (its date is implausible) */
  date_flag?: boolean;
}

export async function searchFiles(
  sql: Sql,
  p: SearchParams,
): Promise<{ total: number; items: FileListItem[] }> {
  const limit = Math.min(p.limit ?? 50, 200);
  const offset = Math.max(p.offset ?? 0, 0);
  const q = p.q?.trim() ?? "";
  const like = "%" + q.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
  const where = sql`
    extract_ok
    ${
      q
        ? sql`and (to_tsvector('simple', coalesce(file_name,'') || ' ' || coalesce(title,'') || ' ' || coalesce(author,'') || ' ' ||
          coalesce(last_modified_by,'') || ' ' || coalesce(company,'') || ' ' || coalesce(software,'')) @@ plainto_tsquery('simple', ${q})
          or title ilike ${like} or author ilike ${like} or file_name ilike ${like})`
        : sql``
    }
    ${p.category ? sql`and category = ${p.category}` : sql``}
    ${p.fileType ? sql`and file_type = ${p.fileType}` : sql``}
    ${p.hasAuthor ? sql`and author is not null` : sql``}
    ${p.createdFrom ? sql`and created_at >= make_timestamptz(${p.createdFrom}::int, 1, 1, 0, 0, 0, 'UTC')` : sql``}
    ${p.createdTo ? sql`and created_at < make_timestamptz(${p.createdTo}::int + 1, 1, 1, 0, 0, 0, 'UTC')` : sql``}`;
  const [count] = await sql<{ n: number }[]>`select count(*)::int as n from files where ${where}`;
  const items = await sql<FileListItem[]>`
    select f.id::int, f.file_name, f.file_type, f.title, f.author, f.company, f.software, f.created_at, f.category,
           (select p.identity_id::int from edges e join persons p on p.id = e.dst_id
             where e.src_type = 'file' and e.src_id = f.id and e.rule = 'authored_by' limit 1) as author_identity_id,
           exists(select 1 from flags fl where fl.file_id = f.id and fl.rule = 'date_after_collection') as date_flag
    from files f where ${where}
    -- implausible dates (after the collection) would otherwise top the newest-first list (#63)
    order by (f.author is null), date_flag, f.created_at desc nulls last, f.id limit ${limit} offset ${offset}`;
  return { total: count!.n, items };
}

export async function collectionStats(sql: Sql) {
  const [r] = await sql<
    {
      files: number;
      parsed: number;
      persons: number;
      identities: number;
      software: number;
      devices: number;
      edges: number;
      flags: number;
    }[]
  >`
    select (select count(*) from files)::int as files, (select count(*) from files where extract_ok)::int as parsed,
           (select count(*) from persons)::int as persons, (select count(*) from identities)::int as identities,
           (select count(*) from software)::int as software, (select count(*) from devices)::int as devices,
           (select count(*) from edges where not generic)::int as edges, (select count(*) from flags)::int as flags`;
  const types = await sql<
    { file_type: string; n: number }[]
  >`select file_type, count(*)::int as n from files where extract_ok and file_type is not null group by 1 order by 2 desc limit 15`;
  const categories = await sql<
    { category: string; n: number }[]
  >`select category, count(*)::int as n from files where category is not null group by 1 order by 2 desc`;
  return { ...r!, types, categories };
}

/** One file as the file page shows it: every column except the raw ExifTool record and the pipeline run. */
export interface FileDetailRow {
  id: number;
  source_path: string;
  file_name: string;
  ext: string | null;
  file_type: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  sha256: string;
  title: string | null;
  subject: string | null;
  author: string | null;
  last_modified_by: string | null;
  company: string | null;
  creator_tool: string | null;
  producer: string | null;
  software: string | null;
  camera_make: string | null;
  camera_model: string | null;
  page_count: number | null;
  revision: number | null;
  word_count: number | null;
  created_at: Date | null;
  modified_at: Date | null;
  extract_ok: boolean;
  extract_error: string | null;
  category: string | null;
  category_confidence: number | null;
  category_source: string | null;
}

export interface FileFlagRow {
  rule: string;
  detail: JsonObject;
}

export async function fileDetail(sql: Sql, id: number) {
  // bigint columns are cast so they arrive as numbers (postgres.js returns int8 as strings)
  const [file] = await sql<FileDetailRow[]>`
    select id::int, source_path, file_name, ext, file_type, mime_type, size_bytes::float8 as size_bytes, sha256,
           title, subject, author, last_modified_by, company, creator_tool, producer, software, camera_make,
           camera_model, page_count, revision, word_count, created_at, modified_at, extract_ok, extract_error,
           category, category_confidence, category_source
    from files where id = ${id}`;
  if (!file) return null;
  const flags = await sql<
    FileFlagRow[]
  >`select rule, detail from flags where file_id = ${id} order by rule`;
  const connections = await sql<
    {
      id: number;
      rule: string;
      generic: boolean;
      direction: string;
      other_type: string;
      other_id: number;
      label: string | null;
      evidence: unknown;
      explanation: string | null;
    }[]
  >`
    select e.id::int, e.rule, e.generic, 'out' as direction, e.dst_type as other_type, e.dst_id::int as other_id,
           coalesce(p.display_name, s.display_name, d.make || ' ' || d.model, f.file_name) as label, e.evidence, e.explanation
    from edges e
    left join persons p on e.dst_type = 'person' and p.id = e.dst_id
    left join software s on e.dst_type = 'software' and s.id = e.dst_id
    left join devices d on e.dst_type = 'device' and d.id = e.dst_id
    left join files f on e.dst_type = 'file' and f.id = e.dst_id
    where e.src_type = 'file' and e.src_id = ${id}
    union all
    select e.id::int, e.rule, e.generic, 'in', 'file', e.src_id::int, f.file_name, e.evidence, e.explanation
    from edges e join files f on f.id = e.src_id
    where e.dst_type = 'file' and e.dst_id = ${id}
    order by 2`;
  const identities = await sql<{ person_id: number; identity_id: number | null }[]>`
    select p.id::int as person_id, p.identity_id::int from edges e join persons p on p.id = e.dst_id where e.src_type = 'file' and e.src_id = ${id} and e.dst_type = 'person'`;
  const session = await sql<
    { id: number; file_name: string; title: string | null; created_at: Date | null }[]
  >`
    with recursive comp(id) as (
      select ${id}::bigint
      union
      select case when e.src_id = c.id then e.dst_id else e.src_id end
      from edges e join comp c on (e.src_id = c.id or e.dst_id = c.id)
      where e.rule = 'created_near' and e.src_type = 'file' and e.dst_type = 'file'
    )
    select f.id::int, f.file_name, f.title, f.created_at from comp join files f on f.id = comp.id
    where f.id <> ${id} order by f.created_at, f.id limit 200`;
  return { file, flags, connections, identities, session };
}

export async function identityProfile(sql: Sql, identityId: number) {
  const [identity] = await sql`select * from identities where id = ${identityId}`;
  if (!identity) return null;
  const aliases = await sql<
    {
      id: number;
      display_name: string;
      variants: string[];
      file_count: number;
      is_generic: boolean;
    }[]
  >`
    select id::int, display_name, variants, file_count, is_generic from persons where identity_id = ${identityId} order by file_count desc`;
  const ids = aliases.map((a) => a.id);
  const files = await sql<(FileListItem & { role: string; alias: string })[]>`
    select distinct on (f.id) f.id::int, f.file_name, f.file_type, f.title, f.author, f.company, f.software, f.created_at, f.category, e.rule as role, p.display_name as alias
    from edges e join files f on f.id = e.src_id join persons p on p.id = e.dst_id
    where e.dst_type = 'person' and e.dst_id = any(${ids}) order by f.id limit 500`;
  const decisions = await sql`
    select d.decision, d.p_same, d.source, a.display_name as a_name, b.display_name as b_name
    from identity_decisions d join persons a on a.id = d.person_a join persons b on b.id = d.person_b
    where (d.person_a = any(${ids}) or d.person_b = any(${ids}))
      and d.source = (select source from identity_decisions order by created_at desc, id desc limit 1)
    order by d.p_same desc nulls last limit 50`;
  return { identity, aliases, files, decisions };
}

export async function hubProfile(sql: Sql, type: "software" | "device", id: number) {
  const [node] =
    type === "software"
      ? await sql`select * from software where id = ${id}`
      : await sql`select * from devices where id = ${id}`;
  if (!node) return null;
  const files = await sql<FileListItem[]>`
    select f.id::int, f.file_name, f.file_type, f.title, f.author, f.company, f.software, f.created_at, f.category
    from edges e join files f on f.id = e.src_id where e.dst_type = ${type} and e.dst_id = ${id} order by f.created_at nulls last limit 500`;
  return { node, files };
}

export interface GraphNode {
  id: string;
  type: string;
  label: string;
  generic: boolean;
  ref: number;
}
export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  rule: string;
  generic: boolean;
  edge_id: number | null;
}

/**
 * 2-hop neighbourhood of a file, person/identity, software or device node (US-5). Hubs are capped
 * at `perHub` files so popular hubs cannot explode the view; generic edges only when requested.
 */
export async function neighborhood(
  sql: Sql,
  start: { type: string; id: number },
  opts: { includeGeneric?: boolean; perHub?: number } = {},
) {
  const perHub = opts.perHub ?? 12;
  const includeGeneric = opts.includeGeneric ?? false;
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  const key = (t: string, i: number) => `${t}:${i}`;

  const labelRows = async (type: string, ids: number[]) => {
    if (!ids.length) return [];
    if (type === "file")
      return sql<
        { id: number; label: string; generic: boolean }[]
      >`select id::int, coalesce(left(title, 40), file_name) as label, false as generic from files where id = any(${ids})`;
    if (type === "person")
      return sql<
        { id: number; label: string; generic: boolean }[]
      >`select id::int, display_name as label, is_generic as generic from persons where id = any(${ids})`;
    if (type === "software")
      return sql<
        { id: number; label: string; generic: boolean }[]
      >`select id::int, display_name as label, is_generic as generic from software where id = any(${ids})`;
    return sql<
      { id: number; label: string; generic: boolean }[]
    >`select id::int, trim(make || ' ' || model) as label, false as generic from devices where id = any(${ids})`;
  };
  const addNodes = async (pairs: { type: string; id: number }[]) => {
    const byType = new Map<string, number[]>();
    for (const p of pairs)
      if (!nodes.has(key(p.type, p.id))) byType.set(p.type, [...(byType.get(p.type) ?? []), p.id]);
    for (const [type, ids] of byType)
      for (const r of await labelRows(type, [...new Set(ids)]))
        nodes.set(key(type, r.id), {
          id: key(type, r.id),
          type,
          label: r.label,
          generic: r.generic,
          ref: r.id,
        });
  };
  type E = {
    id: number;
    src_type: string;
    src_id: number;
    dst_type: string;
    dst_id: number;
    rule: string;
    generic: boolean;
  };
  const addEdges = (rows: E[]) => {
    for (const e of rows)
      edges.set(`e${e.id}`, {
        id: `e${e.id}`,
        source: key(e.src_type, e.src_id),
        target: key(e.dst_type, e.dst_id),
        rule: e.rule,
        generic: e.generic,
        edge_id: e.id,
      });
  };
  const edgesOf = async (type: string, id: number, cap: number) =>
    sql<E[]>`
      (select id::int, src_type, src_id::int, dst_type, dst_id::int, rule, generic from edges
        where src_type = ${type} and src_id = ${id} ${includeGeneric ? sql`` : sql`and not generic`} limit ${cap})
      union
      (select id::int, src_type, src_id::int, dst_type, dst_id::int, rule, generic from edges
        where dst_type = ${type} and dst_id = ${id} ${includeGeneric ? sql`` : sql`and not generic`} limit ${cap})`;

  // Start: for a person, expand to all name variants of its identity.
  let starts = [start];
  if (start.type === "identity" || start.type === "person") {
    const persons =
      start.type === "identity"
        ? await sql<{ id: number }[]>`select id::int from persons where identity_id = ${start.id}`
        : await sql<
            { id: number }[]
          >`select id::int from persons where identity_id = (select identity_id from persons where id = ${start.id}) or id = ${start.id}`;
    starts = persons.map((p) => ({ type: "person", id: p.id }));
    for (let i = 1; i < starts.length; i++)
      edges.set(`id${starts[0]!.id}-${starts[i]!.id}`, {
        id: `id${starts[0]!.id}-${starts[i]!.id}`,
        source: key("person", starts[0]!.id),
        target: key("person", starts[i]!.id),
        rule: "same_person",
        generic: false,
        edge_id: null,
      });
  }
  await addNodes(starts);
  const hop1: { type: string; id: number }[] = [];
  for (const s of starts) {
    const rows = await edgesOf(s.type, s.id, s.type === "file" ? 50 : perHub * 2);
    addEdges(rows);
    for (const e of rows) {
      const other =
        e.src_type === s.type && e.src_id === s.id
          ? { type: e.dst_type, id: e.dst_id }
          : { type: e.src_type, id: e.src_id };
      hop1.push(other);
    }
  }
  await addNodes(hop1);
  const hop2: { type: string; id: number }[] = [];
  for (const n of hop1.slice(0, 40)) {
    const rows = await edgesOf(n.type, n.id, perHub);
    addEdges(rows);
    for (const e of rows)
      hop2.push(
        e.src_type === n.type && e.src_id === n.id
          ? { type: e.dst_type, id: e.dst_id }
          : { type: e.src_type, id: e.src_id },
      );
  }
  await addNodes(hop2);
  const valid = [...edges.values()].filter((e) => nodes.has(e.source) && nodes.has(e.target));
  return { nodes: [...nodes.values()], edges: valid };
}

export async function edgeDetail(sql: Sql, id: number) {
  const [e] = await sql<
    {
      id: number;
      src_type: string;
      src_id: number;
      dst_type: string;
      dst_id: number;
      rule: string;
      generic: boolean;
      evidence: {
        fields: { file_id?: number; field: string; value: string }[];
        detail?: Record<string, unknown>;
      };
      explanation: string | null;
      explanation_source: string | null;
    }[]
  >`
    select id::int, src_type, src_id::int, dst_type, dst_id::int, rule, generic, evidence, explanation, explanation_source from edges where id = ${id}`;
  if (!e) return null;
  const label = async (type: string, nid: number): Promise<string> => {
    const rows =
      type === "file"
        ? await sql<
            { l: string }[]
          >`select file_name || coalesce(' ("' || left(title, 60) || '")', '') as l from files where id = ${nid}`
        : type === "person"
          ? await sql<{ l: string }[]>`select display_name as l from persons where id = ${nid}`
          : type === "software"
            ? await sql<{ l: string }[]>`select display_name as l from software where id = ${nid}`
            : await sql<
                { l: string }[]
              >`select trim(make || ' ' || model) as l from devices where id = ${nid}`;
    return rows[0]?.l ?? `${type} ${nid}`;
  };
  return {
    ...e,
    source_label: await label(e.src_type, e.src_id),
    target_label: await label(e.dst_type, e.dst_id),
  };
}

export async function saveExplanation(sql: Sql, id: number, text: string, source: string) {
  await sql`update edges set explanation = ${text}, explanation_source = ${source} where id = ${id}`;
}

export async function logSearch(
  sql: Sql,
  entry: {
    user_ref: string | null;
    query: string;
    filters: JsonObject;
    result_count: number;
    latency_ms: number;
  },
) {
  await sql`insert into search_log (user_ref, query, filters, result_count, latency_ms) values (${entry.user_ref}, ${entry.query}, ${sql.json(entry.filters)}, ${entry.result_count}, ${entry.latency_ms})`;
}

/** The identity a person value belongs to, or null (unknown person, or not resolved yet). */
export async function identityOfPerson(sql: Queryable, personId: number): Promise<number | null> {
  const [p] = await sql<
    { identity_id: number | null }[]
  >`select identity_id::int from persons where id = ${personId}`;
  return p?.identity_id ?? null;
}

/** Readiness check: number of files and of applied migrations. */
export async function healthCounts(sql: Queryable): Promise<{ files: number; migrations: number }> {
  const [r] = await sql<
    { files: number; migrations: number }[]
  >`select (select count(*) from files)::int as files, (select count(*) from schema_migrations)::int as migrations`;
  return r!;
}

export async function logAsk(
  sql: Sql,
  entry: {
    user_ref: string | null;
    question: string;
    outcome: string;
    blocked_layer: string | null;
    sql: string | null;
    row_count: number;
    latency_ms: number;
    error: string | null;
  },
) {
  await sql`insert into ask_log (user_ref, question, outcome, blocked_layer, sql, row_count, latency_ms, error)
    values (${entry.user_ref}, ${entry.question}, ${entry.outcome}, ${entry.blocked_layer}, ${entry.sql}, ${entry.row_count}, ${entry.latency_ms}, ${entry.error})`;
}

const likePattern = (q: string) => "%" + q.replace(/[\\%_]/g, (c) => "\\" + c) + "%";

/** Overview dashboard: files by year (embedded creation dates, plausible range), flags by rule, top identities/software. */
export async function overviewStats(sql: Sql) {
  const years = await sql<{ year: number; n: number }[]>`
    select extract(year from created_at)::int as year, count(*)::int as n from files
    where extract_ok and created_at >= '1985-01-01' and created_at < '2011-01-01' group by 1 order by 1`;
  const [undated] = await sql<{ n: number }[]>`
    select count(*)::int as n from files
    where extract_ok and (created_at is null or created_at < '1985-01-01' or created_at >= '2011-01-01')`;
  const flags = await sql<{ rule: string; n: number }[]>`
    select rule, count(*)::int as n from flags group by 1 order by 2 desc, 1`;
  const topIdentities = await sql<{ id: number; display_name: string; file_count: number }[]>`
    select i.id::int, i.display_name, i.file_count from identities i
    where exists (select 1 from persons p where p.identity_id = i.id and not p.is_generic)
    order by i.file_count desc, i.id limit 8`;
  const topSoftware = await sql<{ id: number; display_name: string; file_count: number }[]>`
    select id::int, display_name, file_count from software where not is_generic
    order by file_count desc, id limit 8`;
  const flagged = await sql<
    { id: number; file_name: string; title: string | null; rule: string }[]
  >`
    select f.id::int, f.file_name, f.title, fl.rule from flags fl join files f on f.id = fl.file_id
    order by fl.id limit 6`;
  return { years, undated: undated!.n, flags, topIdentities, topSoftware, flagged };
}

export interface QuickResult {
  files: { id: number; file_name: string; title: string | null; file_type: string | null }[];
  people: { id: number; display_name: string; file_count: number }[];
}

/** Command palette (⌘K): a few files and identities whose title / name contains the text. */
export async function quickSearch(sql: Sql, q: string, limit = 6): Promise<QuickResult> {
  const text = q.trim().slice(0, 100);
  if (text.length < 2) return { files: [], people: [] };
  const like = likePattern(text);
  const n = Math.min(Math.max(limit, 1), 20);
  // every word must occur, in any order: "Exploration Spiral Acquisition" finds "Exploration Spiral I Acquisition
  // Strategy" (simulated users, round 4); the whole phrase and a title prefix rank first
  const words = text
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .slice(0, 8)
    .map(likePattern);
  const files = await sql<QuickResult["files"]>`
    select id::int, file_name, title, file_type from files
    where extract_ok and (title ilike ${like} or file_name ilike ${like}
      ${words.length > 1 ? sql`or title ilike all(${words})` : sql``})
    order by (title ilike ${like}) desc, (title ilike ${likePattern(text).slice(1)}) desc, id limit ${n}`;
  const people = await sql<QuickResult["people"]>`
    select i.id::int, i.display_name, i.file_count from identities i
    where i.display_name ilike ${like}
       or exists (select 1 from persons p where p.identity_id = i.id and p.display_name ilike ${like})
    order by i.file_count desc, i.id limit ${n}`;
  return { files, people };
}

export interface IdentityListItem {
  id: number;
  display_name: string;
  member_count: number;
  file_count: number;
  generic: boolean;
  variants: string[];
}

/** People directory: identities by number of files, optionally filtered by name or variant. */
export async function listIdentities(
  sql: Sql,
  p: { q?: string; limit?: number; offset?: number; includeGeneric?: boolean },
): Promise<{ total: number; items: IdentityListItem[] }> {
  const limit = Math.min(p.limit ?? 50, 200);
  const offset = Math.max(p.offset ?? 0, 0);
  const q = p.q?.trim() ?? "";
  const where = sql`
    true
    ${q ? sql`and (i.display_name ilike ${likePattern(q)} or exists (select 1 from persons p where p.identity_id = i.id and p.display_name ilike ${likePattern(q)}))` : sql``}
    ${p.includeGeneric ? sql`` : sql`and exists (select 1 from persons p where p.identity_id = i.id and not p.is_generic)`}`;
  const [count] = await sql<
    { n: number }[]
  >`select count(*)::int as n from identities i where ${where}`;
  const items = await sql<IdentityListItem[]>`
    select i.id::int, i.display_name, i.member_count, i.file_count,
           coalesce(bool_and(p.is_generic), false) as generic,
           coalesce(array_agg(p.display_name order by p.file_count desc, p.id) filter (where p.id is not null), '{}') as variants
    from identities i left join persons p on p.identity_id = i.id
    where ${where}
    group by i.id order by i.file_count desc, i.id limit ${limit} offset ${offset}`;
  return { total: count!.n, items };
}
