import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { ExifTool } from "exiftool-vendored";
import type { FileRecord } from "@sg/core";
import { logger } from "@sg/db";
import { mapTags } from "../mapTags";

const run = promisify(execFile);

export function sha256File(p: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash("sha256");
    createReadStream(p)
      .on("data", (d) => h.update(d))
      .on("end", () => resolve(h.digest("hex")))
      .on("error", reject);
  });
}

async function mapPool<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]!);
      }
    }),
  );
  return out;
}

/** Extracts every file in `dir` (one Govdocs1 thread) into FileRecords. */
export async function extractDir(
  et: ExifTool,
  dir: string,
  sourcePrefix: string,
  concurrency = 8,
): Promise<FileRecord[]> {
  const names = (await readdir(dir)).filter((n) => !n.startsWith(".")).sort();
  return mapPool(names, concurrency, async (name) => {
    const p = path.join(dir, name);
    const st = await stat(p);
    const sha256 = await sha256File(p);
    const base = {
      source_path: `${sourcePrefix}/${name}`,
      file_name: name,
      size_bytes: st.size,
      sha256,
    };
    try {
      const tags = await et.read(p);
      return mapTags(tags as unknown as Record<string, unknown>, base);
    } catch (err) {
      return {
        ...mapTags({}, base),
        extract_ok: false,
        extract_error: String((err as Error).message).slice(0, 300),
      };
    }
  });
}

export interface ExtractOptions {
  zipsDir: string;
  outDir: string;
  workDir: string;
  threads: string[];
  concurrency: number;
}

/**
 * Streams one zip at a time: unzip -> ExifTool -> JSONL -> delete extracted files. Resumable: a
 * thread whose JSONL already exists is skipped (checkpoint per zip). Only metadata is kept.
 */
export async function extractThreads(
  opts: ExtractOptions,
): Promise<{ files: number; ok: number; threads: number }> {
  await mkdir(opts.outDir, { recursive: true });
  const et = new ExifTool({
    maxProcs: Math.max(2, Math.min(8, opts.concurrency)),
    taskTimeoutMillis: 60_000,
  });
  let files = 0;
  let ok = 0;
  try {
    for (const t of opts.threads) {
      const outFile = path.join(opts.outDir, `${t}.jsonl`);
      if (existsSync(outFile)) {
        const lines = (await readFile(outFile, "utf8")).trim().split("\n");
        files += lines.length;
        ok += lines.filter((l) => (JSON.parse(l) as FileRecord).extract_ok).length;
        logger.info({ thread: t }, "extract: checkpoint found, skipping");
        continue;
      }
      const zip = path.join(opts.zipsDir, `${t}.zip`);
      const work = path.join(opts.workDir, t);
      await rm(work, { recursive: true, force: true });
      await mkdir(work, { recursive: true });
      const t0 = Date.now();
      await run("unzip", ["-qq", "-o", zip, "-d", work], { maxBuffer: 1 << 26 });
      const records = await extractDir(et, path.join(work, t), `govdocs1/${t}`, opts.concurrency);
      await writeFile(outFile + ".tmp", records.map((r) => JSON.stringify(r)).join("\n") + "\n");
      await run("mv", [outFile + ".tmp", outFile]);
      await rm(work, { recursive: true, force: true });
      const good = records.filter((r) => r.extract_ok).length;
      files += records.length;
      ok += good;
      logger.info(
        { thread: t, files: records.length, ok: good, seconds: (Date.now() - t0) / 1000 },
        "extract: thread done",
      );
    }
  } finally {
    await et.end();
  }
  return { files, ok, threads: opts.threads.length };
}
