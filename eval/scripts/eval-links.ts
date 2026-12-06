/**
 * Link quality (proposal: 100 sampled links judged, >=80% valid), overall and by rule, with Wilson CIs.
 *
 * The sample is stratified by rule (proportional quotas with a floor of 8, then a random cut to 100, so a small rule
 * can end with fewer than 8) and drawn from the links shown by default, i.e.
 * without generic values (`sg sample`). Its unweighted rate over-represents the three small rules, so a weighted
 * estimate is reported as well (post-hoc): each rule's rate weighted by its share of the non-generic edges.
 */
import { stratifiedProportion, wilson } from "@sg/core";
import { closeSql, getSql } from "@sg/db";
import { loadGold } from "./gold";
import { pct, readJson, writeMarkdown, writeResult } from "./lib";

const links = readJson<{ item_id: string; rule: string }[]>("eval/data/samples/links.json");
const gold = loadGold("links");
const judged = links.filter((l) => gold.labels.has(l.item_id));
const valid = judged.filter((l) => gold.labels.get(l.item_id) === "valid");
const byRule = Object.fromEntries(
  [...new Set(judged.map((l) => l.rule))].sort().map((r) => {
    const items = judged.filter((l) => l.rule === r);
    const k = items.filter((l) => gold.labels.get(l.item_id) === "valid").length;
    return [r, { n: items.length, valid: k, ...wilson(k, items.length) }];
  }),
);
const overall = wilson(valid.length, judged.length);

// population the sample was drawn from: non-generic edges per rule
const sql = getSql();
const population = Object.fromEntries(
  (
    await sql<{ rule: string; n: number }[]>`
      select rule, count(*)::int as n from edges where not generic group by rule order by rule`
  ).map((r) => [r.rule, r.n]),
);
await closeSql();
const popTotal = Object.values(population).reduce((a, x) => a + x, 0);
const weighted = stratifiedProportion(
  Object.entries(byRule).map(([r, v]) => ({ weight: population[r] ?? 0, n: v.n, k: v.valid })),
);

writeResult(
  "links",
  {
    label_source: gold.source,
    excluded: gold.excluded,
    n: judged.length,
    valid: valid.length,
    overall,
    by_rule: byRule,
    weighted: {
      method:
        "post-hoc: per-rule rates weighted by each rule's share of the non-generic edges; 95% interval: Wilson at the Kish effective sample size",
      population,
      population_total: popTotal,
      ...weighted,
    },
  },
  { "links.valid_rate": overall.p, "links.valid_rate_weighted": weighted.p },
);
writeMarkdown(
  "links",
  `# Link quality (labels: ${gold.source})\n\n${valid.length}/${judged.length} valid = ${pct(overall.p)} (95% CI ${pct(overall.lo)}–${pct(overall.hi)}), unweighted.\n\nThe sample is stratified by rule (quotas with a floor of 8 before a random cut to 100, so the n column can be below 8) and excludes generic links (hidden by default). Weighted by each rule's share of the ${popTotal.toLocaleString("en-US")} non-generic edges (post-hoc): ${pct(weighted.p)} (95% CI ${pct(weighted.lo)}–${pct(weighted.hi)}, effective n ${weighted.nEff.toFixed(0)}).\n\n| Rule | Edges (non-generic) | Share | n | Valid |\n|---|---|---|---|---|\n${Object.entries(
    byRule,
  )
    .map(
      ([r, v]) =>
        `| ${r} | ${(population[r] ?? 0).toLocaleString("en-US")} | ${pct((population[r] ?? 0) / popTotal)} | ${v.n} | ${pct(v.p)} |`,
    )
    .join("\n")}\n`,
);
console.log({ overall, weighted });
