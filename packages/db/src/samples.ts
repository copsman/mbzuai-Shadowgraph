import type { Queryable } from "./client";

/** Reads for `sg sample`, which draws the seeded evaluation samples before any model runs. */

export interface SampleFile {
  id: string;
  source_path: string;
  file_type: string | null;
  title: string | null;
  subject: string | null;
  software: string | null;
  page_count: number | null;
  company: string | null;
  author: string | null;
}

/** Parsed files with the metadata annotators see, in id order. */
export async function sampleFiles(sql: Queryable): Promise<SampleFile[]> {
  return sql<SampleFile[]>`
    select id, source_path, file_type, title, subject, software, page_count, company, author from files where extract_ok order by id`;
}

export interface SampleEdge {
  id: string;
  rule: string;
  src_id: string;
  dst_type: string;
  dst_id: string;
  evidence: unknown;
}

/** The links shown by default (generic values hidden), in id order. */
export async function sampleEdges(sql: Queryable): Promise<SampleEdge[]> {
  return sql<SampleEdge[]>`
    select id, rule, src_id, dst_type, dst_id, evidence from edges where not generic order by id`;
}

/** A file's metadata for a link item, with its creation time as an ISO string; null if there is no such file. */
export async function sampleFileMeta(sql: Queryable, id: number) {
  const [f] = await sql<
    {
      source_path: string;
      file_type: string;
      title: string | null;
      author: string | null;
      last_modified_by: string | null;
      company: string | null;
      software: string | null;
      created_at: Date | null;
    }[]
  >`
    select source_path, file_type, title, author, last_modified_by, company, software, created_at from files where id = ${id}`;
  return f ? { ...f, created_at: f.created_at?.toISOString() ?? null } : null;
}

/** The whole row of a hub node (person, software; any other type reads devices), or null. */
export async function hubRow(
  sql: Queryable,
  type: string,
  id: number,
): Promise<Record<string, unknown> | null> {
  const table = type === "person" ? "persons" : type === "software" ? "software" : "devices";
  const [r] = await sql`select * from ${sql(table)} where id = ${id}`;
  return r ?? null;
}
