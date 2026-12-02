/**
 * Samples for the v1.2 feature benchmarks, drawn with the seeds pre-registered in docs/evaluation.md
 * ("v1.2 feature benchmarks"). Development and test samples never overlap; files looked at while the features
 * were built are excluded. Gold answers are stored as stable keys (file ids, SHA-256, the author's normalized
 * name), not identity ids, so a graph rebuild cannot change them.
 *
 *   pnpm tsx eval/scripts/sample-scenarios.ts
 */
import { writeFileSync } from "node:fs";
import { mulberry32, shuffle, titleWords } from "@sg/core";
import { closeSql, getSql } from "@sg/db";

const EXCLUDED = new Set([2441]); // used interactively while building the scenarios
const SEEDS = {
  attribution_dev: 20261202,
  attribution_test: 20261203,
  leak_dev: 20261204,
  leak_test: 20261205,
  graph_views: 20261206,
};
const sql = getSql();

/** Draws `n` items from the pool not already used, with its own seed. */
function draw<T extends { file_id: number }>(
  pool: T[],
  n: number,
  seed: number,
  used: Set<number>,
) {
  const out = shuffle(
    pool.filter((p) => !used.has(p.file_id)),
    mulberry32(seed),
  )
    .slice(0, n)
    .sort((a, b) => a.file_id - b.file_id);
  for (const o of out) used.add(o.file_id);
  return out;
}

const save = (name: string, seed: number, selection: string, items: unknown[]) =>
  writeFileSync(
    `eval/data/samples/${name}.json`,
    JSON.stringify({ seed, selection, n: items.length, items }, null, 2) + "\n",
  );

// Attribution: files whose author is a non-generic person of an identity with at least two authored files.
const authored = await sql<{ file_id: number; file_name: string; author_norm: string }[]>`
  with a as (
    select distinct on (f.id) f.id::int as file_id, f.file_name, p.name_norm as author_norm, p.identity_id
    from files f
    join edges e on e.src_type = 'file' and e.src_id = f.id and e.rule = 'authored_by'
    join persons p on p.id = e.dst_id
    where f.extract_ok and not p.is_generic and p.identity_id is not null
    order by f.id, e.id)
  select file_id, file_name, author_norm from a
  where identity_id in (select identity_id from a group by identity_id having count(*) >= 2)
  order by file_id`;
const attrPool = authored.filter((r) => !EXCLUDED.has(r.file_id));
const usedAttr = new Set<number>();
const attrSel =
  "files authored by a non-generic person whose identity has >= 2 authored files; author hidden";
save(
  "attribution_dev",
  SEEDS.attribution_dev,
  attrSel,
  draw(attrPool, 50, SEEDS.attribution_dev, usedAttr),
);
save(
  "attribution_test",
  SEEDS.attribution_test,
  attrSel,
  draw(attrPool, 100, SEEDS.attribution_test, usedAttr),
);

// Leak: source files with at least two significant title words and a creation time.
const titled = await sql<
  {
    file_id: number;
    file_name: string;
    title: string;
    sha256: string;
    author_norm: string | null;
  }[]
>`
  select f.id::int as file_id, f.file_name, f.title, f.sha256,
    (select p.name_norm from edges e join persons p on p.id = e.dst_id
      where e.src_type = 'file' and e.src_id = f.id and e.rule = 'authored_by' and not p.is_generic
        and p.identity_id is not null
      order by e.id limit 1) as author_norm
  from files f
  where f.extract_ok and f.created_at is not null and f.title is not null
  order by f.id`;
const leakPool = titled.filter((r) => titleWords(r.title).length >= 2 && !EXCLUDED.has(r.file_id));
const usedLeak = new Set<number>();
const leakSel =
  "files with >= 2 significant title words and a creation time; leaked copies built per level";
save("leak_dev", SEEDS.leak_dev, leakSel, draw(leakPool, 25, SEEDS.leak_dev, usedLeak));
save("leak_test", SEEDS.leak_test, leakSel, draw(leakPool, 50, SEEDS.leak_test, usedLeak));

// Graph views: the one-hop neighbourhood of files that have at least one non-generic link.
const linked = await sql<{ file_id: number; file_name: string }[]>`
  select f.id::int as file_id, f.file_name from files f
  where f.extract_ok and exists (
    select 1 from edges e where e.src_type = 'file' and e.src_id = f.id and not e.generic)
  order by f.id`;
save(
  "graph_views",
  SEEDS.graph_views,
  "files with >= 1 non-generic link; the view is the file's one-hop neighbourhood",
  draw(
    linked.filter((r) => !EXCLUDED.has(r.file_id)),
    30,
    SEEDS.graph_views,
    new Set(),
  ),
);

// Confirmation views, added after the first grounding results (docs/evaluation.md): disjoint from graph_views.
const firstViews = new Set(
  draw(
    linked.filter((r) => !EXCLUDED.has(r.file_id)),
    30,
    SEEDS.graph_views,
    new Set(),
  ).map((v) => v.file_id),
);
save(
  "graph_views_confirm",
  20261207,
  "as graph_views, disjoint from it; drawn after the first grounding results to confirm the corrected check",
  draw(
    linked.filter((r) => !EXCLUDED.has(r.file_id)),
    30,
    20261207,
    firstViews,
  ),
);

console.log(
  `pools: attribution ${attrPool.length}, leak ${leakPool.length}, graph ${linked.length}; samples written`,
);
await closeSql();
