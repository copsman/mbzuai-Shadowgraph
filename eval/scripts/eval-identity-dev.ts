/**
 * Development run for identity-resolution v2 on the HELD-OUT development sample (name_pairs_dev.json),
 * so that design changes are not tuned on the test sample. Labels: AI-annotator consensus (dev only).
 */
import { mapPool, wilson } from "@sg/core";
import { createModels } from "@sg/ai";
import { loadGold } from "./gold";
import { pct, readJson, writeMarkdown, writeResult } from "./lib";

const pairs = readJson<
  {
    item_id: string;
    a: { value: string; seen_in: string[] };
    b: { value: string; seen_in: string[] };
  }[]
>("eval/data/samples/name_pairs_dev.json");
const gold = loadGold("name_pairs_dev");
const items = pairs.filter((p) => gold.labels.has(p.item_id));
const goldSame = items.map((p) => gold.labels.get(p.item_id) === "same");
const { models } = createModels({ cacheDir: "eval/cache", sql: null });
const out: Record<
  string,
  { accuracy: number; precision: number; recall: number; f1: number; lo: number; hi: number }
> = {};
for (const name of ["jev", "jev-v2", "gpt", "baseline"] as const) {
  const res = await mapPool(items, 8, (p) => models[name].samePerson({ a: p.a, b: p.b }));
  const pred = res.map((r) => r.decision === "same");
  const tp = pred.filter((x, i) => x && goldSame[i]).length;
  const fp = pred.filter((x, i) => x && !goldSame[i]).length;
  const fn = pred.filter((x, i) => !x && goldSame[i]).length;
  const k = pred.filter((x, i) => x === goldSame[i]).length;
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  const w = wilson(k, pred.length);
  out[name] = {
    accuracy: k / pred.length,
    precision,
    recall,
    f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0,
    lo: w.lo,
    hi: w.hi,
  };
}
writeResult("identity_dev", {
  label_source: gold.source,
  n: items.length,
  same: goldSame.filter(Boolean).length,
  models: out,
});
writeMarkdown(
  "identity_dev",
  `# Identity resolution — development sample (n=${items.length}, ${goldSame.filter(Boolean).length} same; labels: ${gold.source})\n\n| Model | Accuracy (95% CI) | Precision | Recall | F1 |\n|---|---|---|---|---|\n${Object.entries(
    out,
  )
    .map(
      ([k, v]) =>
        `| ${k} | ${pct(v.accuracy)} (${pct(v.lo)}–${pct(v.hi)}) | ${v.precision.toFixed(2)} | ${v.recall.toFixed(2)} | ${v.f1.toFixed(2)} |`,
    )
    .join("\n")}\n`,
);
console.log(JSON.stringify(out, null, 1));
process.exit(0);
