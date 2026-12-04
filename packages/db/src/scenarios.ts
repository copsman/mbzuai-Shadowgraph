import {
  normalizeName,
  normalizeSoftware,
  titleWords,
  type AuthoredFile,
  type CandidateFile,
  type CollabLink,
  type LeakInput,
  type PersonLink,
  type TamperFile,
} from "@sg/core";
import type { JsonObject } from "@sg/core";
import type { Sql } from "./client";

/**
 * Candidate queries for the investigation scenarios (US-20 – US-24). These only gather plausible rows; the scoring
 * and ranking live in @sg/core/scenarios so they are pure and tested.
 */

const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : d ? String(d) : null);
const like = (w: string) => `%${w.replace(/[\\%_]/g, (c) => "\\" + c)}%`;

type FileRow = Omit<CandidateFile, "created_at"> & { created_at: Date | null };
const FILE_COLS = (sql: Sql) =>
  sql`f.id::int, f.file_name, f.title, f.sha256, f.author, f.last_modified_by, f.company, f.software, f.created_at,
      nullif(trim(coalesce(f.camera_make, '') || ' ' || coalesce(f.camera_model, '')), '') as camera`;

/** Leak-trace input from a file in the collection (when the operator picks the leaked file there). */
export async function leakInputFromFile(
  sql: Sql,
  id: number,
): Promise<(LeakInput & { file_id: number; file_name: string }) | null> {
  const [f] = await sql<
    FileRow[]
  >`select ${FILE_COLS(sql)} from files f where f.id = ${id} and f.extract_ok`;
  if (!f) return null;
  return {
    file_id: f.id,
    file_name: f.file_name,
    sha256: f.sha256,
    title: f.title,
    author: f.author,
    last_modified_by: f.last_modified_by,
    company: f.company,
    software: f.software,
    created_at: iso(f.created_at),
    camera: f.camera ?? null,
  };
}

/** Files that could be the source of a leaked file: identical content, similar titles, same names, same session, same org + software. */
export async function leakCandidates(
  sql: Sql,
  leak: LeakInput,
  opts: { excludeId?: number; limit?: number } = {},
): Promise<CandidateFile[]> {
  const limit = Math.min(opts.limit ?? 150, 400);
  const seen = new Map<number, CandidateFile>();
  const take = (rows: FileRow[]) => {
    for (const r of rows)
      if (r.id !== opts.excludeId && !seen.has(r.id))
        seen.set(r.id, { ...r, created_at: iso(r.created_at) });
  };
  if (leak.sha256)
    take(
      await sql<
        FileRow[]
      >`select ${FILE_COLS(sql)} from files f where f.sha256 = ${leak.sha256.toLowerCase()} order by f.id limit 50`,
    );
  const words = titleWords(leak.title);
  if (words.length) {
    const patterns = words.map(like);
    take(
      await sql<FileRow[]>`
        select ${FILE_COLS(sql)} from files f
        where f.extract_ok and f.title ilike any(${patterns})
        order by (select count(*) from unnest(${patterns}::text[]) p where f.title ilike p) desc, f.id limit ${limit}`,
    );
  }
  const names = [leak.author, leak.last_modified_by]
    .map((v) => normalizeName(v)?.norm)
    .filter((v): v is string => !!v);
  if (names.length)
    take(
      await sql<FileRow[]>`
        select distinct ${FILE_COLS(sql)} from persons p
        join persons q on q.identity_id = p.identity_id
        join edges e on e.dst_type = 'person' and e.dst_id = q.id and e.rule in ('authored_by', 'last_modified_by')
        join files f on f.id = e.src_id
        where p.name_norm = any(${names}) and not p.is_generic order by 1 limit ${limit}`,
    );
  if (leak.created_at) {
    const t = new Date(leak.created_at);
    if (!Number.isNaN(t.getTime()))
      take(
        await sql<FileRow[]>`
          select ${FILE_COLS(sql)} from files f
          where f.created_at between ${new Date(t.getTime() - 10 * 60_000)} and ${new Date(t.getTime() + 10 * 60_000)} order by f.id limit 100`,
      );
  }
  const sw = normalizeSoftware(leak.software);
  if (leak.company && sw)
    take(
      await sql<
        FileRow[]
      >`select ${FILE_COLS(sql)} from files f where lower(f.company) = ${leak.company.trim().toLowerCase()} and f.software = ${sw} order by f.id limit 100`,
    );
  return [...seen.values()];
}

/** The people (identities) on a set of files, as author or last editor. */
export async function peopleOnFiles(sql: Sql, fileIds: number[]): Promise<PersonLink[]> {
  if (!fileIds.length) return [];
  return sql<PersonLink[]>`
    select e.src_id::int as file_id, p.identity_id::int as identity_id, coalesce(i.display_name, p.display_name) as name,
           case e.rule when 'authored_by' then 'author' else 'last_editor' end as role, p.is_generic as generic
    from edges e join persons p on p.id = e.dst_id left join identities i on i.id = p.identity_id
    where e.src_type = 'file' and e.src_id = any(${fileIds}) and e.dst_type = 'person'
      and e.rule in ('authored_by', 'last_modified_by') and p.identity_id is not null
    order by e.src_id, e.rule, p.identity_id, e.id`;
}

/** Authored files that resemble a target (same org or software, same day, similar title) — for "who wrote this". */
export async function authorCandidates(
  sql: Sql,
  t: {
    id?: number;
    title?: string | null;
    company?: string | null;
    software?: string | null;
    created_at?: string | null;
  },
  limit = 600,
): Promise<AuthoredFile[]> {
  const sw = normalizeSoftware(t.software);
  const words = titleWords(t.title).map(like);
  const day = t.created_at ? new Date(t.created_at) : null;
  const dayOk = day && !Number.isNaN(day.getTime());
  const sameOrg = t.company
    ? sql`lower(f.company) = ${t.company.trim().toLowerCase()}`
    : sql`false`;
  const sameSw = sw ? sql`f.software = ${sw}` : sql`false`;
  const titleHit = words.length ? sql`f.title ilike any(${words})` : sql`false`;
  const sameDay = dayOk
    ? sql`f.created_at between ${new Date(day!.getTime() - 86_400_000)} and ${new Date(day!.getTime() + 86_400_000)}`
    : sql`false`;
  const rows = await sql<(Omit<AuthoredFile, "created_at"> & { created_at: Date | null })[]>`
    select f.id::int as file_id, f.title, f.company, f.software, f.created_at,
           p.identity_id::int as identity_id, coalesce(i.display_name, p.display_name) as name, p.is_generic as generic
    from files f
    join edges e on e.src_type = 'file' and e.src_id = f.id and e.rule = 'authored_by'
    join persons p on p.id = e.dst_id left join identities i on i.id = p.identity_id
    where p.identity_id is not null and f.id <> ${t.id ?? -1} and (${sameOrg} or ${sameSw} or ${titleHit} or ${sameDay})
    -- most relevant first, so the cap drops the weakest candidates (it used to drop by file id: #27 dev analysis)
    order by (${sameOrg})::int * 4 + (${sameDay})::int * 2 + (${titleHit})::int * 2 + (${sameSw})::int desc, f.id
    limit ${limit}`;
  return rows.map((r) => ({ ...r, created_at: iso(r.created_at) }));
}

/** Target metadata for "who wrote this" from a file in the collection. */
export async function authorTarget(sql: Sql, id: number) {
  const [f] = await sql<
    {
      id: number;
      file_name: string;
      title: string | null;
      company: string | null;
      software: string | null;
      created_at: Date | null;
      author: string | null;
    }[]
  >`
    select id::int, file_name, title, company, software, created_at, author from files where id = ${id}`;
  return f ? { ...f, created_at: iso(f.created_at) } : null;
}

/** Everything a person touched: files (with dates), organizations, software, devices, collaborators, flags. */
export async function footprint(sql: Sql, identityId: number) {
  const [identity] = await sql<
    { id: number; display_name: string }[]
  >`select id::int, display_name from identities where id = ${identityId}`;
  if (!identity) return null;
  const persons = await sql<
    { id: number }[]
  >`select id::int from persons where identity_id = ${identityId}`;
  const pids = persons.map((p) => p.id);
  const files = await sql<
    {
      id: number;
      title: string | null;
      file_name: string;
      created_at: Date | null;
      company: string | null;
      software: string | null;
      camera: string | null;
      role: string;
    }[]
  >`
    select distinct on (f.id) f.id::int, f.title, f.file_name, f.created_at, f.company, f.software,
           nullif(trim(coalesce(f.camera_make,'') || ' ' || coalesce(f.camera_model,'')), '') as camera, e.rule as role
    from edges e join files f on f.id = e.src_id
    where e.dst_type = 'person' and e.dst_id = any(${pids}) and e.rule in ('authored_by', 'last_modified_by')
    order by f.id, e.rule`;
  const fileIds = files.map((f) => f.id);
  const collab = fileIds.length
    ? await sql<CollabLink[]>`
        select p.identity_id::int as identity_id, coalesce(i.display_name, p.display_name) as name, e.src_id::int as file_id,
               case when e.rule = 'last_modified_by' then 'they_edited' else 'edited_their_file' end as kind
        from edges e join persons p on p.id = e.dst_id left join identities i on i.id = p.identity_id
        where e.src_type = 'file' and e.src_id = any(${fileIds}) and e.dst_type = 'person'
          and e.rule in ('authored_by', 'last_modified_by') and p.identity_id <> ${identityId} and not p.is_generic
        union
        select p.identity_id::int, coalesce(i.display_name, p.display_name), other.id::int, 'same_work_session'
        from edges s
        join files other on other.id = case when s.src_id = any(${fileIds}) then s.dst_id else s.src_id end
        join edges a on a.src_type = 'file' and a.src_id = other.id and a.rule = 'authored_by'
        join persons p on p.id = a.dst_id left join identities i on i.id = p.identity_id
        where s.rule = 'created_near' and (s.src_id = any(${fileIds}) or s.dst_id = any(${fileIds}))
          and p.identity_id <> ${identityId} and not p.is_generic`
    : [];
  const flags = fileIds.length
    ? await sql<
        { file_id: number; rule: string }[]
      >`select file_id::int, rule from flags where file_id = any(${fileIds})`
    : [];
  return {
    identity,
    files: files.map((f) => ({ ...f, created_at: iso(f.created_at) })),
    collab,
    flags,
  };
}

/** Files for the tampering check, optionally limited to one person or organization. */
export async function tamperingFiles(
  sql: Sql,
  scope: { identity?: number; company?: string } = {},
): Promise<TamperFile[]> {
  const filter = scope.identity
    ? sql`and f.id in (select e.src_id from edges e join persons p on p.id = e.dst_id where e.dst_type = 'person' and p.identity_id = ${scope.identity})`
    : scope.company
      ? sql`and f.company ilike ${like(scope.company)}`
      : sql``;
  return sql<TamperFile[]>`
    with sprawl as (
      select lower(title) as k from files where extract_ok and title is not null and length(title) > 8
      group by 1 having count(distinct sha256) >= 3
    )
    select f.id::int, f.file_name, f.title, f.file_type, f.software, f.sha256,
           coalesce(array_agg(fl.rule) filter (where fl.rule is not null), '{}') as flags
    from files f left join flags fl on fl.file_id = f.id
    where f.extract_ok ${filter} and (
      fl.id is not null
      or f.software ~* '(powerpoint|impress|keynote|excel|lotus 1 2 3|quattro|photoshop|gimp|paint shop|acdsee|lightroom|picasa)'
      or lower(f.title) in (select k from sprawl)
    )
    group by f.id order by f.id limit 3000`;
}

export interface CaseRow {
  id: number;
  scenario: "leak" | "author" | "footprint" | "tampering";
  title: string;
  inputs: unknown;
  results: unknown;
  summary: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: Date;
}

/** A case to save: its inputs and a snapshot of its results are stored as JSON. */
export type NewCase = Omit<CaseRow, "id" | "created_at" | "inputs" | "results"> & {
  inputs: JsonObject;
  results: JsonObject;
};

export async function createCase(sql: Sql, c: NewCase): Promise<number> {
  const [row] = await sql<{ id: number }[]>`
    insert into cases (scenario, title, inputs, results, summary, notes, created_by)
    values (${c.scenario}, ${c.title}, ${sql.json(c.inputs)}, ${sql.json(c.results)}, ${c.summary}, ${c.notes}, ${c.created_by})
    returning id::int`;
  return row!.id;
}

export async function listCases(sql: Sql, limit = 20) {
  return sql<Pick<CaseRow, "id" | "scenario" | "title" | "created_by" | "created_at">[]>`
    select id::int, scenario, title, created_by, created_at from cases order by created_at desc, id desc limit ${Math.min(limit, 100)}`;
}

export async function getCase(sql: Sql, id: number): Promise<CaseRow | null> {
  const [c] = await sql<
    CaseRow[]
  >`select id::int, scenario, title, inputs, results, summary, notes, created_by, created_at from cases where id = ${id}`;
  return c ?? null;
}
