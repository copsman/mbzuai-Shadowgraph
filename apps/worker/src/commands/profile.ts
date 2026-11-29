import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { FileRecord } from "@sg/core";

const FIELDS = [
  "author",
  "last_modified_by",
  "company",
  "title",
  "software",
  "created_at",
  "modified_at",
  "page_count",
  "camera_model",
] as const;

function populate(records: FileRecord[]) {
  const n = records.length;
  const out: Record<string, number> = {};
  for (const f of FIELDS)
    out[f] = n ? records.filter((r) => r[f] !== null && r[f] !== undefined).length / n : 0;
  return out;
}

/** Field-population and parse-rate profile (the proposal's week-1 data check, on 1,000 and on all files). */
export async function profileRecords(records: FileRecord[], outFile: string) {
  const byType = new Map<string, { n: number; ok: number }>();
  for (const r of records) {
    const t = (r.file_type ?? r.ext ?? "unknown").toUpperCase();
    const e = byType.get(t) ?? { n: 0, ok: 0 };
    e.n++;
    if (r.extract_ok) e.ok++;
    byType.set(t, e);
  }
  const ok = records.filter((r) => r.extract_ok);
  const errors = new Map<string, number>();
  for (const r of records)
    if (!r.extract_ok)
      errors.set(
        `${r.ext ?? "?"}: ${r.extract_error ?? "?"}`,
        (errors.get(`${r.ext ?? "?"}: ${r.extract_error ?? "?"}`) ?? 0) + 1,
      );
  const summary = {
    files: records.length,
    parsed_ok: ok.length,
    parse_rate: records.length ? ok.length / records.length : 0,
    distinct_sha256: new Set(records.map((r) => r.sha256)).size,
    population_first_1000: populate(records.slice(0, 1000).filter((r) => r.extract_ok)),
    population_all: populate(ok),
  };
  const profile = {
    summary,
    by_type: Object.fromEntries(
      [...byType.entries()]
        .sort((a, b) => b[1].n - a[1].n)
        .map(([t, v]) => [t, { ...v, rate: v.ok / v.n }]),
    ),
    failures: Object.fromEntries([...errors.entries()].sort((a, b) => b[1] - a[1])),
  };
  await mkdir(path.dirname(outFile), { recursive: true });
  await writeFile(outFile, JSON.stringify(profile, null, 2) + "\n");
  return profile;
}
