#!/usr/bin/env tsx
/**
 * `sg` — Shadowgraph batch worker. Runs outside the web server (serverless functions time out on
 * long jobs). Every stage is recorded in pipeline_runs with the git SHA and a config hash.
 */
import { existsSync, readFileSync } from "node:fs";
import { Command } from "commander";
import path from "node:path";
import type { JsonObject } from "@sg/core";
import {
  closeSql,
  finishRun,
  getSql,
  logger,
  migrate,
  setReadonlyPassword,
  startRun,
} from "@sg/db";
import { extractThreads } from "./commands/extract";
import { loadRecords, readRecords } from "./commands/load";
import { buildGraph } from "./commands/link";
import { profileRecords } from "./commands/profile";
import { drawSamples } from "./commands/sample";
import { categorizeFiles, resolveIdentities } from "./commands/decide";
import { CATEGORY_MODELS, IDENTITY_MODELS, createModels } from "@sg/ai";
import { modelOption, parseNonNegativeInt, parsePositiveInt, parsePositiveNumber } from "./options";

// Load the repository's .env (Node >= 21.7); real environment variables take precedence.
if (existsSync(".env")) process.loadEnvFile(".env");

// one version for the whole repository: the worker reports its package version, which the release sets
const { version } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { version: string };
const program = new Command().name("sg").description("Shadowgraph batch worker").version(version);

function threadRange(spec: string): string[] {
  const [a, b] = spec.split("-").map((x) => Number.parseInt(x, 10));
  if (a === undefined || Number.isNaN(a)) throw new Error(`bad --threads ${spec}`);
  const end = b ?? a;
  return Array.from({ length: end - a + 1 }, (_, i) => String(a + i).padStart(3, "0"));
}

/** Wraps a stage: opens a pipeline_runs row, logs, closes it with counts or the error. */
async function stage<T extends JsonObject>(
  name: string,
  params: JsonObject,
  fn: () => Promise<T>,
  record = true,
) {
  const sql = getSql();
  const runId = record ? await startRun(sql, name, params) : 0;
  const log = logger.child({ stage: name, run: runId });
  const t0 = Date.now();
  log.info(params, "stage started");
  try {
    const counts = await fn();
    if (record) await finishRun(sql, runId, "ok", { ...counts, seconds: (Date.now() - t0) / 1000 });
    const finished: JsonObject = { ...counts, seconds: (Date.now() - t0) / 1000 };
    log.info(finished, "stage finished");
    return counts;
  } catch (err) {
    log.error({ err }, "stage failed");
    if (record)
      await finishRun(sql, runId, "failed", {}, { message: String((err as Error).message) });
    process.exitCode = 1;
    throw err;
  }
}

program
  .command("db:migrate")
  .description("apply SQL migrations")
  .action(async () => {
    const applied = await migrate(getSql());
    logger.info({ applied }, "migrations applied");
  });

program
  .command("db:readonly-password")
  .description(
    "set the password of the read-only role used for model-generated SQL (from SG_READONLY_PASSWORD)",
  )
  .action(async () => {
    const pw = process.env.SG_READONLY_PASSWORD;
    if (!pw || pw.length < 8) throw new Error("set SG_READONLY_PASSWORD (>= 8 characters) in .env");
    await setReadonlyPassword(getSql(), pw);
    logger.info("sg_readonly password set");
  });

program
  .command("extract")
  .description("extract metadata from Govdocs1 zip threads into JSONL (one file per thread)")
  .option("--zips <dir>", "directory with NNN.zip files", ".data/zips")
  .option("--out <dir>", "output directory for NNN.jsonl", "data/metadata")
  .option("--work <dir>", "scratch directory for unzipped files", ".data/work")
  .option("--threads <range>", "thread range, e.g. 0-19", "0-19")
  .option("--concurrency <n>", "parallel files", parsePositiveInt, 8)
  .action(async (o) => {
    await stage("extract", o, async () =>
      extractThreads({
        zipsDir: path.resolve(o.zips),
        outDir: path.resolve(o.out),
        workDir: path.resolve(o.work),
        threads: threadRange(o.threads),
        concurrency: o.concurrency,
      }),
    );
  });

program
  .command("profile")
  .description("data profile: parse rate by file type and field population (first N files and all)")
  .option("--in <path>", "metadata directory or .jsonl(.gz)", "data/metadata")
  .option("--out <file>", "output JSON", "data/profile.json")
  .action(async (o) => {
    const records = await readRecords(path.resolve(o.in));
    const profile = await profileRecords(records, path.resolve(o.out));
    console.log(JSON.stringify(profile.summary, null, 2));
  });

program
  .command("load")
  .description("load extracted metadata into the database (replaces existing graph data)")
  .option("--in <path>", "metadata directory or .jsonl(.gz)", "data/metadata.jsonl.gz")
  .action(async (o) => {
    await stage("load", o, async () => {
      const records = await readRecords(path.resolve(o.in));
      return { files: await loadRecords(getSql(), records, null) };
    });
  });

program
  .command("link")
  .description("build hub nodes, edges (with evidence) and consistency flags")
  .option("--window <minutes>", "created_near window in minutes", parsePositiveNumber, 10)
  .action(async (o) => {
    await stage("link", o, async () => buildGraph(getSql(), { windowMinutes: o.window }));
  });

program
  .command("sample")
  .description(
    "draw the seeded evaluation samples (name pairs, files, links) before any model runs",
  )
  .option("--zips <dir>", "Govdocs1 zips (for annotator content previews)", ".data/zips")
  .option("--out <dir>", "output directory", "eval/data/samples")
  .option("--seed <n>", "random seed", parseNonNegativeInt, 20261128)
  .action(async (o) => {
    await stage("sample", o, async () =>
      drawSamples(getSql(), path.resolve(o.zips), path.resolve(o.out), o.seed),
    );
  });

program
  .command("identities")
  .description(
    "resolve name variants into identities (blocking + decision model + constrained clustering)",
  )
  .addOption(modelOption(IDENTITY_MODELS))
  .option("--cache <dir>", "model response cache directory", "data/cache")
  .action(async (o: { model: (typeof IDENTITY_MODELS)[number]; cache: string }) => {
    const { models } = createModels({ cacheDir: o.cache, sql: getSql() });
    await stage("identities", o, async () => resolveIdentities(getSql(), models[o.model]));
  });

program
  .command("categorize")
  .description("assign each file a broad category from its metadata")
  .addOption(modelOption(CATEGORY_MODELS))
  .option("--cache <dir>", "model response cache directory", "data/cache")
  .action(async (o: { model: (typeof CATEGORY_MODELS)[number]; cache: string }) => {
    const { models } = createModels({ cacheDir: o.cache, sql: getSql() });
    await stage("categorize", o, async () => categorizeFiles(getSql(), models[o.model]));
  });

program.hook("postAction", async () => {
  await closeSql();
});

program.parseAsync(process.argv).catch((err) => {
  console.error(err);
  process.exit(1);
});
