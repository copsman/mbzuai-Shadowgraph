import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { jaroWinkler, stratifiedSample } from "@sg/core";
import {
  blockedPairs,
  hubRow,
  personContexts,
  sampleEdges,
  sampleFileMeta,
  sampleFiles,
  type Sql,
} from "@sg/db";

const run = promisify(execFile);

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
  const files = await sampleFiles(sql);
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
  const edges = await sampleEdges(sql);
  const pickedEdges = stratifiedSample(edges, (e) => e.rule, 100, seed + 2, 8);
  const nodeLabel = (type: string, id: number) =>
    type === "file" ? sampleFileMeta(sql, id) : hubRow(sql, type, id);
  const linkItems = [];
  for (const [i, e] of pickedEdges.entries()) {
    linkItems.push({
      item_id: `LK${String(i + 1).padStart(3, "0")}`,
      edge_id: Number(e.id),
      rule: e.rule,
      evidence: e.evidence,
      source_file: await sampleFileMeta(sql, Number(e.src_id)),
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
