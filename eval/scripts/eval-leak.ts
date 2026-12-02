/**
 * Leak-trace benchmark (US-20), protocol in docs/evaluation.md ("v1.2 feature benchmarks", post-hoc criteria).
 * Each sampled source file gets a synthetic leaked copy at levels A, B and C (benchLib.makeLeak). The trace must
 * rank the source (or an identical copy) in its top 5 sources and the source's author in its top 3 suspects.
 * Baseline: the same candidates ranked by title similarity alone.
 *
 *   pnpm eval:leak          test sample → eval/results/leak.{json,md} + metrics.json
 *   pnpm eval:leak --dev    development sample → eval/results/leak_dev.{json,md} (no metrics)
 */
import { mcnemarExact, mulberry32, traceLeak, wilson, type CandidateFile } from "@sg/core";
import { closeSql, getSql, leakCandidates, leakInputFromFile, peopleOnFiles } from "@sg/db";
import {
  LEAK_LEVELS,
  discordant,
  inTop,
  makeLeak,
  rankOf,
  rate,
  titleOnlyRanking,
  type LeakLevel,
} from "./benchLib";
import { pct, readJson, writeMarkdown, writeResult } from "./lib";

const dev = process.argv.includes("--dev");
const name = dev ? "leak_dev" : "leak";
const sample = readJson<{
  seed: number;
  items: { file_id: number; file_name: string; sha256: string; author_norm: string | null }[];
}>(`eval/data/samples/leak_${dev ? "dev" : "test"}.json`);
const sql = getSql();

type Row = {
  file_id: number;
  level: LeakLevel;
  candidates: number;
  source_rank: number | null;
  baseline_rank: number | null;
  author_rank: number | null; // null also when the source has no non-generic author
  has_author: boolean;
};
const rows: Row[] = [];
for (const it of sample.items) {
  const src = await leakInputFromFile(sql, it.file_id);
  if (!src) throw new Error(`sample item ${it.file_id} cannot be resolved`);
  const [gold] = it.author_norm
    ? await sql<{ identity_id: number }[]>`
        select identity_id::int from persons where name_norm = ${it.author_norm} and identity_id is not null`
    : [];
  const isSource = (f: CandidateFile) => f.id === it.file_id || f.sha256 === it.sha256;
  for (const [li, level] of LEAK_LEVELS.entries()) {
    // one generator per (sample seed, file, level): reproducible, independent of the order of the items
    const rand = mulberry32(sample.seed + it.file_id * 3 + li);
    const leak = makeLeak(
      { ...src, id: it.file_id, sha256: it.sha256 } as CandidateFile,
      level,
      rand,
    );
    const candidates = await leakCandidates(sql, leak);
    const people = await peopleOnFiles(
      sql,
      candidates.map((c) => c.id),
    );
    const r = traceLeak(leak, candidates, people);
    rows.push({
      file_id: it.file_id,
      level,
      candidates: candidates.length,
      source_rank: rankOf(r.sources, (s) => isSource(s.item)),
      baseline_rank: rankOf(titleOnlyRanking(leak, candidates), (s) => isSource(s.item)),
      author_rank: gold ? rankOf(r.suspects, (s) => s.item.identity_id === gold.identity_id) : null,
      has_author: !!gold,
    });
  }
}

const ci = (xs: boolean[]) => {
  const r = rate(xs);
  return { ...r, ...wilson(r.k, r.n) };
};
type Ci = ReturnType<typeof ci>;
interface LevelSummary {
  source_top1: Ci;
  source_top5: Ci;
  baseline_top5: Ci;
  mcnemar_top5: { b: number; c: number; p: number };
  author_top3: Ci;
}
const levels = {} as Record<LeakLevel, LevelSummary>;
for (const level of LEAK_LEVELS) {
  const rs = rows.filter((r) => r.level === level);
  const src5 = rs.map((r) => inTop(r.source_rank, 5));
  const base5 = rs.map((r) => inTop(r.baseline_rank, 5));
  const d = discordant(src5, base5);
  levels[level] = {
    source_top1: ci(rs.map((r) => inTop(r.source_rank, 1))),
    source_top5: ci(src5),
    baseline_top5: ci(base5),
    mcnemar_top5: { ...d, p: mcnemarExact(d.b, d.c) },
    author_top3: ci(rs.filter((r) => r.has_author).map((r) => inTop(r.author_rank, 3))),
  };
}

writeResult(
  name,
  { sample: { seed: sample.seed, n: sample.items.length }, levels, rows },
  dev
    ? {}
    : Object.fromEntries(
        LEAK_LEVELS.flatMap((l) => [
          [`leak.${l}.source_top5_rate`, levels[l].source_top5.p],
          [`leak.${l}.baseline_top5_rate`, levels[l].baseline_top5.p],
          [`leak.${l}.author_top3_rate`, levels[l].author_top3.p],
        ]),
      ),
);
const cell = (r: ReturnType<typeof ci>) =>
  `${r.k}/${r.n} = ${pct(r.p)} [${pct(r.lo)}, ${pct(r.hi)}]`;
writeMarkdown(
  name,
  `# Leak-trace benchmark (${dev ? "development" : "test"} sample, post-hoc, synthetic leaks)

${sample.items.length} source files (seed ${sample.seed}), each leaked at three levels:
- **A:** new hash, names removed.
- **B:** A plus a perturbed title.
- **C:** B without organization and time.

"Source" means the source file or an identical copy of it.

| Level | Source in top 1 | Source in top 5 | Title-only baseline, top 5 | McNemar p (top 5) | Author in top 3 suspects |
|---|---|---|---|---|---|
${LEAK_LEVELS.map((l) => `| ${l} | ${cell(levels[l].source_top1)} | ${cell(levels[l].source_top5)} | ${cell(levels[l].baseline_top5)} | ${levels[l].mcnemar_top5.p.toFixed(4)} | ${cell(levels[l].author_top3)} |`).join("\n")}

The author column counts only sources with a non-generic author identity.
`,
);
for (const l of LEAK_LEVELS)
  console.log(
    `${name} ${l}: source top5 ${pct(levels[l].source_top5.p)} (baseline ${pct(levels[l].baseline_top5.p)}), author top3 ${pct(levels[l].author_top3.p)}`,
  );
await closeSql();
