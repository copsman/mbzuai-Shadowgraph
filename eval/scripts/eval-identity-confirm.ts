/**
 * Post-hoc confirmation of identity v2 on a FRESH sample (eval/data/samples/name_pairs_confirm.json; protocol in
 * docs/evaluation.md). v2 was designed after v1's errors on the original test sample; these pairs played no part
 * in its design. Criteria (eval/thresholds.json, post_hoc): v2 accuracy >= 75% and above the rule baseline.
 * Labels: consensus of two blind AI annotators. Run once; every model call is replayed from eval/cache.
 */
import { mapPool, mcnemarExact, wilson } from "@sg/core";
import { createModels } from "@sg/ai";
import { binaryScores, discordant } from "./benchLib";
import { loadGold } from "./gold";
import { pct, readJson, writeMarkdown, writeResult } from "./lib";

const pairs = readJson<
  {
    item_id: string;
    a: { value: string; seen_in: string[] };
    b: { value: string; seen_in: string[] };
  }[]
>("eval/data/samples/name_pairs_confirm.json");
const gold = loadGold("name_pairs_confirm");
const items = pairs.filter((p) => gold.labels.has(p.item_id));
const goldSame = items.map((p) => gold.labels.get(p.item_id) === "same");
const { models } = createModels({ cacheDir: "eval/cache", sql: null });

const SYSTEMS = ["jev-v2", "jev", "baseline"] as const;
const preds: Record<string, boolean[]> = {};
for (const name of SYSTEMS) {
  const res = await mapPool(items, 8, (p) => models[name].samePerson({ a: p.a, b: p.b }));
  preds[name] = res.map((r) => r.decision === "same");
}
const scores = Object.fromEntries(
  SYSTEMS.map((name) => {
    const s = binaryScores(preds[name]!, goldSame);
    const w = wilson(s.correct, s.n);
    return [name, { ...s, lo: w.lo, hi: w.hi }];
  }),
);
const correct = (name: string) => preds[name]!.map((p, i) => p === goldSame[i]);
const paired = (x: string, y: string) => {
  const d = discordant(correct(x), correct(y));
  return { only_first_correct: d.b, only_second_correct: d.c, p_value: mcnemarExact(d.b, d.c) };
};
const mcnemar = {
  jev_v2_vs_baseline: paired("jev-v2", "baseline"),
  jev_v2_vs_jev: paired("jev-v2", "jev"),
};
const v2 = scores["jev-v2"]!;
const base = scores.baseline!;
const same = goldSame.filter(Boolean).length;

writeResult(
  "identity_confirm",
  {
    method:
      "post-hoc confirmation on a fresh sample (seed 20261204, disjoint from the test and development samples), run once",
    label_source: gold.source,
    excluded_disagreements: gold.excluded,
    n: items.length,
    gold_same: same,
    models: scores,
    mcnemar,
  },
  {
    "identity.confirm.jev_v2.accuracy": v2.accuracy,
    "identity.confirm.jev_v2.f1": v2.f1,
    "identity.confirm.jev_v2.beats_baseline": v2.accuracy > base.accuracy,
    "identity.confirm.baseline.accuracy": base.accuracy,
  },
);
writeMarkdown(
  "identity_confirm",
  `# Identity v2 on a fresh sample (post-hoc confirmation)\n\nn = ${items.length} pairs (${same} same; labels: ${gold.source}; ${gold.excluded} annotator disagreements left out). Always answering "different" would score ${pct((items.length - same) / items.length)}.\n\n| System | Accuracy (95% CI) | Precision | Recall | F1 (same) |\n|---|---|---|---|---|\n${SYSTEMS.map(
    (k) => {
      const s = scores[k]!;
      return `| ${k} | ${pct(s.accuracy)} (${pct(s.lo)}–${pct(s.hi)}) | ${s.precision.toFixed(2)} | ${s.recall.toFixed(2)} | ${s.f1.toFixed(2)} |`;
    },
  ).join(
    "\n",
  )}\n\nMcNemar (exact): v2 vs baseline p = ${mcnemar.jev_v2_vs_baseline.p_value.toFixed(3)}; v2 vs v1 p = ${mcnemar.jev_v2_vs_jev.p_value.toFixed(3)}.\n`,
);
console.log(JSON.stringify({ n: items.length, same, scores, mcnemar }, null, 1));
process.exit(0);
