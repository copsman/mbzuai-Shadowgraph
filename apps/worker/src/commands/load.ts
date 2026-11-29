import { createReadStream, statSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import { FileRecordSchema, type FileRecord } from "@sg/core";
import type { Sql } from "@sg/db";

/** Reads FileRecords from a directory of NNN.jsonl files or a single .jsonl / .jsonl.gz file. */
export async function readRecords(input: string): Promise<FileRecord[]> {
  const sources = statSync(input).isDirectory()
    ? (await readdir(input))
        .filter((f) => f.endsWith(".jsonl"))
        .sort()
        .map((f) => path.join(input, f))
    : [input];
  const out: FileRecord[] = [];
  for (const src of sources) {
    const stream = src.endsWith(".gz")
      ? createReadStream(src).pipe(createGunzip())
      : createReadStream(src);
    for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
      if (!line.trim()) continue;
      out.push(FileRecordSchema.parse(JSON.parse(line)));
    }
  }
  return out;
}

const FILE_COLUMNS = [
  "source_path",
  "file_name",
  "ext",
  "file_type",
  "mime_type",
  "size_bytes",
  "sha256",
  "title",
  "subject",
  "author",
  "last_modified_by",
  "company",
  "creator_tool",
  "producer",
  "software",
  "camera_make",
  "camera_model",
  "page_count",
  "revision",
  "word_count",
  "created_at",
  "modified_at",
  "extract_ok",
  "extract_error",
  "raw",
] as const;

/** Replaces all graph data with the given records (idempotent full reload). */
export async function loadRecords(
  sql: Sql,
  records: FileRecord[],
  runId: number | null,
): Promise<number> {
  await sql`truncate edges, flags, identity_decisions, persons, identities, software, devices, files restart identity cascade`;
  const batch = 1000;
  for (let i = 0; i < records.length; i += batch) {
    const rows = records.slice(i, i + batch).map((r) => {
      const row: Record<string, unknown> = { run_id: runId };
      for (const c of FILE_COLUMNS) row[c] = c === "raw" ? sql.json(r.raw as never) : r[c];
      return row;
    });
    await sql`insert into files ${sql(rows as never)}`;
  }
  return records.length;
}
