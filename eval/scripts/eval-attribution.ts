/**
 * Attribution benchmark for "Who wrote this document?" (US-21), protocol in docs/evaluation.md
 * ("v1.2 feature benchmarks", post-hoc criteria). The author is hidden; the system sees only the title,
 * organization, software and creation time. Evidence scorer (rankAuthors) vs frequency baseline.
 *
 *   pnpm eval:attribution          test sample → eval/results/attribution.{json,md} + metrics.json
 *   pnpm eval:attribution --dev    development sample → eval/results/attribution_dev.{json,md} (no metrics)
 */
import { frequencyBaseline, mcnemarExact, rankAuthors, wilson } from "@sg/core";
import { authorCandidates, authorTarget, closeSql, getSql } from "@sg/db";
import { discordant, inTop, rankOf, rate } from "./benchLib";
import { pct, readJson, writeMarkdown, writeResult } from "./lib";

const dev = process.argv.includes("--dev");
const name = dev ? "attribution_dev" : "attribution";
const sample = readJson<{
  seed: number;
  items: { file_id: number; file_name: string; author_norm: string }[];
}>(`eval/data/samples/attribution_${dev ? "dev" : "test"}.json`);
const sql = getSql();

const rows = [];
for (const it of sample.items) {
  const [gold] = await sql<{ identity_id: number }[]>`
    select identity_id::int from persons where name_norm = ${it.author_norm} and identity_id is not null`;
  const t = await authorTarget(sql, it.file_id);
  if (!gold || !t) throw new Error(`sample item ${it.file_id} cannot be resolved`);
  const target = {
    id: t.id,
    title: t.title,
    company: t.company,
    software: t.software,
    created_at: t.created_at,
  };
  const files = await authorCandidates(sql, target);
  const code = rankAuthors(target, files, 10).map((l) => l.item.identity_id);
  const base = frequencyBaseline(target, files, 10).map((b) => b.identity_id);
  rows.push({
    file_id: it.file_id,
    file_name: it.file_name,
    candidates: files.length,
    code_rank: rankOf(code, (id) => id === gold.identity_id),
    baseline_rank: rankOf(base, (id) => id === gold.identity_id),
  });
}

const code1 = rows.map((r) => inTop(r.code_rank, 1));
const code5 = rows.map((r) => inTop(r.code_rank, 5));
const base1 = rows.map((r) => inTop(r.baseline_rank, 1));
const base5 = rows.map((r) => inTop(r.baseline_rank, 5));
const none = rate(rows.map((r) => r.candidates === 0));
const d1 = discordant(code1, base1);
const p1 = mcnemarExact(d1.b, d1.c);
const ci = (xs: boolean[]) => {
  const r = rate(xs);
  return { ...r, ...wilson(r.k, r.n) };
};
const summary = {
  n: rows.length,
  code: { top1: ci(code1), top5: ci(code5) },
  baseline: { top1: ci(base1), top5: ci(base5) },
  no_candidates: none,
  mcnemar_top1: { ...d1, p: p1 },
};
const beats = summary.code.top1.p > summary.baseline.top1.p && p1 < 0.05;

writeResult(
  name,
  { sample: { seed: sample.seed, n: rows.length }, summary, rows },
  dev
    ? {}
    : {
        "attribution.code.top1_rate": summary.code.top1.p,
        "attribution.code.top5_rate": summary.code.top5.p,
        "attribution.baseline.top1_rate": summary.baseline.top1.p,
        "attribution.baseline.top5_rate": summary.baseline.top5.p,
        "attribution.code.beats_baseline_top1": beats,
      },
);
const line = (label: string, r: ReturnType<typeof ci>) =>
  `| ${label} | ${r.k}/${r.n} | ${pct(r.p)} [${pct(r.lo)}, ${pct(r.hi)}] |`;
writeMarkdown(
  name,
  `# Attribution benchmark (${dev ? "development" : "test"} sample, post-hoc)

"Who wrote this document?" with the author hidden. n = ${rows.length} files (seed ${sample.seed}).
${pct(none.p)} of the files had no candidate at all.

| System | Correct | Rate [95% CI] |
|---|---|---|
${line("Evidence scorer, top-1", summary.code.top1)}
${line("Evidence scorer, top-5", summary.code.top5)}
${line("Frequency baseline, top-1", summary.baseline.top1)}
${line("Frequency baseline, top-5", summary.baseline.top5)}

Top-1, paired: scorer only ${d1.b}, baseline only ${d1.c}; exact McNemar p ${p1 < 0.0001 ? "< 0.0001" : `= ${p1.toFixed(4)}`}.
Criterion "beats the baseline on top-1" (higher rate and p < 0.05): **${beats ? "met" : "not met"}**.
`,
);
console.log(
  `${name}: code top1 ${pct(summary.code.top1.p)} top5 ${pct(summary.code.top5.p)} | baseline top1 ${pct(summary.baseline.top1.p)} top5 ${pct(summary.baseline.top5.p)} | p=${p1.toFixed(4)}`,
);
await closeSql();
