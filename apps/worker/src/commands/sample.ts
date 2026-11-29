import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  candidatePairs,
  jaroWinkler,
  normalizeName,
  stratifiedSample,
  type NormalizedName,
} from "@sg/core";
import type { Sql } from "@sg/db";

const run = promisify(execFile);

export interface PersonContext {
  id: number;
  value: string;
  seen_in: string[];
}

/** Short context strings for a person: title / organization / software / year of up to 3 files. */
export async function personContexts(sql: Sql, ids: number[]): Promise<Map<number, string[]>> {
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
    const parts = [
      r.title && `title "${r.title.slice(0, 80)}"`,
      r.company && `organization ${r.company}`,
      r.software && `software ${r.software}`,
      r.year && `year ${r.year}`,
    ].filter(Boolean);
    const list = out.get(Number(r.person_id)) ?? [];
    list.push(parts.join(", ") || "no other metadata");
    out.set(Number(r.person_id), list);
  }
  return out;
}

/** All candidate pairs produced by blocking over non-generic person values. */
export async function blockedPairs(sql: Sql) {
  const persons = await sql<
    { id: string; display_name: string }[]
  >`select id, display_name from persons where not is_generic order by id`;
  const items = persons
    .map((p) => ({ id: Number(p.id), value: p.display_name, name: normalizeName(p.display_name) }))
    .filter((p): p is { id: number; value: string; name: NormalizedName } => p.name !== null);
  return candidatePairs(
    items,
    (x) => x.name,
    (x) => x.id,
  );
}

/** Text preview of the first part of a file's content, used ONLY by annotators (never by the models). */
async function preview(
  zipsDir: string,
  sourcePath: string,
  fileType: string | null,
): Promise<string> {
  const [, thread, name] = sourcePath.split("/");
  const dir = await mkdtemp(path.join(tmpdir(), "sgprev-"));
  try {
    await run("unzip", [
      "-qq",
      "-o",
      path.join(zipsDir, `${thread}.zip`),
      `${thread}/${name}`,
      "-d",
      dir,
    ]);
    const p = path.join(dir, thread!, name!);
    let text = "";
    const t = (fileType ?? "").toUpperCase();
    if (t === "PDF")
      text = (await run("pdftotext", ["-l", "2", "-q", p, "-"], { maxBuffer: 1 << 24 })).stdout;
    else if (["JPEG", "GIF", "PNG", "TIFF", "BMP"].includes(t)) text = `[image file: ${t}]`;
    else if (["DOC", "XLS", "PPT", "RTF"].includes(t)) {
      await run("soffice", ["--headless", "--convert-to", "txt:Text", "--outdir", dir, p], {
        timeout: 60_000,
      }).catch(() => undefined);
      const txt = path.join(dir, name!.replace(/\.[^.]+$/, ".txt"));
      text = await readFile(txt, "utf8").catch(
        async () => (await run("strings", ["-n", "6", p], { maxBuffer: 1 << 24 })).stdout,
      );
    } else {
      text = (await readFile(p, "latin1"))
        .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]+>/g, " ");
    }
    return text.replace(/\s+/g, " ").trim().slice(0, 700) || "[no extractable text]";
  } catch {
    return "[preview unavailable]";
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Draws the three evaluation samples with fixed seeds BEFORE any model predictions exist, so
 * annotation is blind to every system's output. Writes eval/data/samples/*.json.
 */
export async function drawSamples(sql: Sql, zipsDir: string, outDir: string, seed = 20261128) {
  await mkdir(outDir, { recursive: true });

  // 1) 100 name pairs from blocking, stratified by Jaro-Winkler similarity band (easy and hard cases).
  const pairs = await blockedPairs(sql);
  const band = (x: number) => (x >= 0.9 ? "jw>=0.90" : x >= 0.8 ? "jw0.80-0.90" : "jw<0.80");
  const withSim = pairs.map((p) => ({ ...p, jw: jaroWinkler(p.a.name.norm, p.b.name.norm) }));
  const pickedPairs = stratifiedSample(withSim, (p) => band(p.jw), 100, seed, 25);
  const ctx = await personContexts(
    sql,
    pickedPairs.flatMap((p) => [p.a.id, p.b.id]),
  );
  const namePairs = pickedPairs.map((p, i) => ({
    item_id: `NP${String(i + 1).padStart(3, "0")}`,
    person_a: p.a.id,
    person_b: p.b.id,
    stratum: band(p.jw),
    a: { value: p.a.value, seen_in: ctx.get(p.a.id) ?? [] },
    b: { value: p.b.value, seen_in: ctx.get(p.b.id) ?? [] },
  }));

  // 2) 200 files stratified by file type, from successfully parsed files.
  const files = await sql<
    {
      id: string;
      source_path: string;
      file_type: string | null;
      title: string | null;
      subject: string | null;
      software: string | null;
      page_count: number | null;
      company: string | null;
      author: string | null;
    }[]
  >`
    select id, source_path, file_type, title, subject, software, page_count, company, author from files where extract_ok order by id`;
  const pickedFiles = stratifiedSample(files, (f) => f.file_type ?? "?", 200, seed + 1, 2);
  const fileItems = [];
  for (const [i, f] of pickedFiles.entries()) {
    fileItems.push({
      item_id: `FC${String(i + 1).padStart(3, "0")}`,
      file_id: Number(f.id),
      source_path: f.source_path,
      metadata: {
        file_type: f.file_type,
        title: f.title,
        subject: f.subject,
        software: f.software,
        page_count: f.page_count,
        organization: f.company,
        author: f.author,
      },
      content_preview: await preview(zipsDir, f.source_path, f.file_type),
    });
  }

  // 3) 100 links stratified by rule, from the links shown by default (generic hidden).
  const edges = await sql<
    {
      id: string;
      rule: string;
      src_id: string;
      dst_type: string;
      dst_id: string;
      evidence: unknown;
    }[]
  >`
    select id, rule, src_id, dst_type, dst_id, evidence from edges where not generic order by id`;
  const pickedEdges = stratifiedSample(edges, (e) => e.rule, 100, seed + 2, 8);
  const fileMeta = async (id: number) => {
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
  };
  const nodeLabel = async (type: string, id: number) => {
    if (type === "file") return fileMeta(id);
    const table = type === "person" ? "persons" : type === "software" ? "software" : "devices";
    const [r] = await sql.unsafe(`select * from ${table} where id = $1`, [id]);
    return r ?? null;
  };
  const linkItems = [];
  for (const [i, e] of pickedEdges.entries()) {
    linkItems.push({
      item_id: `LK${String(i + 1).padStart(3, "0")}`,
      edge_id: Number(e.id),
      rule: e.rule,
      evidence: e.evidence,
      source_file: await fileMeta(Number(e.src_id)),
      target_type: e.dst_type,
      target: await nodeLabel(e.dst_type, Number(e.dst_id)),
    });
  }

  await writeFile(path.join(outDir, "name_pairs.json"), JSON.stringify(namePairs, null, 2) + "\n");
  await writeFile(path.join(outDir, "files.json"), JSON.stringify(fileItems, null, 2) + "\n");
  await writeFile(path.join(outDir, "links.json"), JSON.stringify(linkItems, null, 2) + "\n");
  return {
    candidate_pairs: pairs.length,
    name_pairs: namePairs.length,
    files: fileItems.length,
    links: linkItems.length,
    seed,
  };
}
