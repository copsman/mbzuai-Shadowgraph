import { createReadStream, statSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import { FileRecordSchema, type FileRecord } from "@sg/core";
import { replaceFiles, type Sql } from "@sg/db";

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

/** Replaces all graph data with the given records (idempotent full reload, one transaction). */
export async function loadRecords(
  sql: Sql,
  records: FileRecord[],
  runId: number | null,
): Promise<number> {
  return replaceFiles(sql, records, runId);
}
