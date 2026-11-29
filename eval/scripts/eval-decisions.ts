/**
 * AI decisions (proposal: "Jev reaches >=75% accuracy and beats a string-similarity and rule-based baseline").
 * Identity resolution on 100 name pairs and categorization on 200 files, for Jev, GPT (small and large) and
 * the rule baselines, on identical inputs. Reports accuracy with Wilson CIs, F1 / macro-F1, confusion
 * matrices, exact McNemar tests, expected calibration error, and (live runs) latency and cost.
 */
import {
  CATEGORIES,
  accuracy,
  confusion,
  expectedCalibrationError,
  macroF1,
  mapPool,
  mcnemarExact,
  percentile,
  wilson,
  type Category,
} from "@sg/core";
import { createModels, type CategoryInput, type DecisionModel } from "@sg/ai";
import { loadGold } from "./gold";
import { pct, readJson, writeMarkdown, writeResult } from "./lib";

interface PairItem {
  item_id: string;
  a: { value: string; seen_in: string[] };
  b: { value: string; seen_in: string[] };
}
interface FileItem {
  item_id: string;
  metadata: {
    file_type: string | null;
    title: string | null;
    subject: string | null;
    software: string | null;
    page_count: number | null;
    organization: string | null;
  };
}

const live = process.env.AI_CACHE_MODE !== "replay";
const { models, log } = createModels({ cacheDir: "eval/cache", sql: null });
const MODELS: [string, DecisionModel][] = [
  ["jev", models.jev],
  ["gpt", models.gpt],
  ["gpt-large", models["gpt-large"]],
  ["baseline", models.baseline],
];
// Identity v2 was developed on the held-out development sample (eval-identity-dev.ts) and is evaluated
// here on the test sample as a post-hoc design, reported alongside the pre-registered v1.
const ID_MODELS: [string, DecisionModel][] = [
  ["jev", models.jev],
  ["jev-v2", models["jev-v2"]],
  ["gpt", models.gpt],
  ["gpt-large", models["gpt-large"]],
  ["baseline", models.baseline],
];

// ---------------- identity ----------------
const pairs = readJson<PairItem[]>("eval/data/samples/name_pairs.json");
const pairGold = loadGold("name_pairs");
const pairItems = pairs.filter((p) => pairGold.labels.has(p.item_id));
const goldSame = pairItems.map((p) => pairGold.labels.get(p.item_id) === "same");
const identity: Record<string, { pred: boolean[]; p: number[]; decisions: string[] }> = {};
for (const [name, m] of ID_MODELS) {
  const out = await mapPool(pairItems, 8, (p) => m.samePerson({ a: p.a, b: p.b }));
  identity[name] = {
    pred: out.map((o) => o.decision === "same"),
    p: out.map((o) => o.p_same),
    decisions: out.map((o) => o.decision),
  };
}
const binScores = (pred: boolean[]) => {
  const tp = pred.filter((x, i) => x && goldSame[i]).length;
  const fp = pred.filter((x, i) => x && !goldSame[i]).length;
  const fn = pred.filter((x, i) => !x && goldSame[i]).length;
  const prec = tp + fp ? tp / (tp + fp) : 0;
  const rec = tp + fn ? tp / (tp + fn) : 0;
  return { precision: prec, recall: rec, f1: prec + rec ? (2 * prec * rec) / (prec + rec) : 0 };
};
const mc = <T>(a: T[], b: T[], gold: T[]) => {
  let onlyA = 0,
    onlyB = 0;
  a.forEach((x, i) => {
    const ca = x === gold[i];
    const cb = b[i] === gold[i];
    if (ca && !cb) onlyA++;
    if (cb && !ca) onlyB++;
  });
  return {
    only_first_correct: onlyA,
    only_second_correct: onlyB,
    p_value: mcnemarExact(onlyA, onlyB),
  };
};
const identityResults = Object.fromEntries(
  Object.entries(identity).map(([name, r]) => {
    const correct = r.pred.filter((x, i) => x === goldSame[i]).length;
    const calib = expectedCalibrationError(r.p, goldSame);
    return [
      name,
      {
        accuracy: correct / r.pred.length,
        ci95: wilson(correct, r.pred.length),
        ...binScores(r.pred),
        ece_p_same: calib.ece,
        reliability: calib.bins,
        decision_counts: r.decisions.reduce<Record<string, number>>(
          (m, d) => ((m[d] = (m[d] ?? 0) + 1), m),
          {},
        ),
      },
    ];
  }),
);

// ---------------- categories ----------------
const files = readJson<FileItem[]>("eval/data/samples/files.json");
const fileGold = loadGold("files");
const fileItems = files.filter((f) => fileGold.labels.has(f.item_id));
const goldCat = fileItems.map((f) => fileGold.labels.get(f.item_id) as Category);
const category: Record<string, { pred: Category[]; conf: number[] }> = {};
for (const [name, m] of MODELS) {
  const out = await mapPool(fileItems, 8, (f) => m.categorize(f.metadata as CategoryInput));
  category[name] = { pred: out.map((o) => o.category), conf: out.map((o) => o.confidence) };
}
const categoryResults = Object.fromEntries(
  Object.entries(category).map(([name, r]) => {
    const correctFlags = r.pred.map((p, i) => p === goldCat[i]);
    const k = correctFlags.filter(Boolean).length;
    return [
      name,
      {
        accuracy: accuracy(goldCat, r.pred),
        ci95: wilson(k, r.pred.length),
        macro_f1: macroF1(goldCat, r.pred, CATEGORIES),
        confusion: { labels: CATEGORIES, matrix: confusion(goldCat, r.pred, CATEGORIES) },
        ece: expectedCalibrationError(r.conf, correctFlags).ece,
      },
    ];
  }),
);
const corr = (pred: unknown[], gold: unknown[]) => pred.map((p, i) => p === gold[i]);

const detail = {
  label_source: {
    name_pairs: pairGold.source,
    files: fileGold.source,
    excluded_disagreements: { name_pairs: pairGold.excluded, files: fileGold.excluded },
  },
  identity: {
    n: pairItems.length,
    gold_same: goldSame.filter(Boolean).length,
    models: identityResults,
    mcnemar: {
      jev_vs_baseline: mc(identity.jev!.pred, identity.baseline!.pred, goldSame),
      jev_vs_gpt: mc(identity.jev!.pred, identity.gpt!.pred, goldSame),
      jev_v2_vs_baseline: mc(identity["jev-v2"]!.pred, identity.baseline!.pred, goldSame),
      jev_v2_vs_jev: mc(identity["jev-v2"]!.pred, identity.jev!.pred, goldSame),
    },
  },
  category: {
    n: fileItems.length,
    gold_distribution: goldCat.reduce<Record<string, number>>(
      (m, c) => ((m[c] = (m[c] ?? 0) + 1), m),
      {},
    ),
    models: categoryResults,
    mcnemar: {
      jev_vs_baseline: mc(category.jev!.pred, category.baseline!.pred, goldCat),
      jev_vs_gpt: mc(category.jev!.pred, category.gpt!.pred, goldCat),
    },
  },
};
void corr;
writeResult("decisions", detail, {
  "identity.jev.accuracy": identityResults.jev!.accuracy,
  "identity.jev.beats_baseline": identityResults.jev!.accuracy > identityResults.baseline!.accuracy,
  "identity.jev_v2.accuracy": identityResults["jev-v2"]!.accuracy,
  "identity.jev_v2.beats_baseline":
    identityResults["jev-v2"]!.accuracy > identityResults.baseline!.accuracy,
  "category.jev.accuracy": categoryResults.jev!.accuracy,
  "category.jev.beats_baseline": categoryResults.jev!.accuracy > categoryResults.baseline!.accuracy,
});
if (live) {
  const calls = log.records.filter((c) => !c.cache_hit && !c.error);
  const groups = [...new Set(calls.map((c) => `${c.model}:${c.task}`))];
  writeResult("decisions_latency_cost", {
    note: "Live run only.",
    by_model_task: Object.fromEntries(
      groups.map((g) => {
        const cs = calls.filter((c) => `${c.model}:${c.task}` === g);
        return [
          g,
          {
            n: cs.length,
            p50_ms: percentile(
              cs.map((c) => c.latency_ms),
              0.5,
            ),
            p95_ms: percentile(
              cs.map((c) => c.latency_ms),
              0.95,
            ),
            cost_per_1000_calls_usd:
              (cs.reduce((s, c) => s + (c.cost_usd ?? 0), 0) / cs.length) * 1000,
          },
        ];
      }),
    ),
  });
}
const idRow = (n: string) => {
  const r = identityResults[n]!;
  return `| ${n} | ${pct(r.accuracy)} (${pct(r.ci95.lo)}–${pct(r.ci95.hi)}) | ${r.precision.toFixed(2)} | ${r.recall.toFixed(2)} | ${r.f1.toFixed(2)} | ${r.ece_p_same.toFixed(3)} |`;
};
const catRow = (n: string) => {
  const r = categoryResults[n]!;
  return `| ${n} | ${pct(r.accuracy)} (${pct(r.ci95.lo)}–${pct(r.ci95.hi)}) | ${r.macro_f1.toFixed(2)} | ${r.ece.toFixed(3)} |`;
};
writeMarkdown(
  "decisions",
  `# AI decisions (labels: ${pairGold.source} / ${fileGold.source})\n\n## Identity resolution (n=${pairItems.length}, ${goldSame.filter(Boolean).length} same)\n\n| Model | Accuracy (95% CI) | Precision | Recall | F1 | ECE |\n|---|---|---|---|---|---|\n${ID_MODELS.map(([n]) => idRow(n)).join("\n")}\n\nMcNemar: Jev v1 vs baseline p=${detail.identity.mcnemar.jev_vs_baseline.p_value.toFixed(4)}; Jev v1 vs GPT p=${detail.identity.mcnemar.jev_vs_gpt.p_value.toFixed(4)}; Jev v2 vs baseline p=${detail.identity.mcnemar.jev_v2_vs_baseline.p_value.toFixed(4)}; Jev v2 vs v1 p=${detail.identity.mcnemar.jev_v2_vs_jev.p_value.toFixed(4)}.\n\n## Categorization (n=${fileItems.length})\n\n| Model | Accuracy (95% CI) | Macro-F1 | ECE |\n|---|---|---|---|\n${MODELS.map(([n]) => catRow(n)).join("\n")}\n\nMcNemar Jev vs baseline p=${detail.category.mcnemar.jev_vs_baseline.p_value.toFixed(4)}; Jev vs GPT p=${detail.category.mcnemar.jev_vs_gpt.p_value.toFixed(4)}.\n`,
);
console.log(
  JSON.stringify(
    {
      label_source: detail.label_source,
      identity: Object.fromEntries(
        Object.entries(identityResults).map(([k, v]) => [
          k,
          { acc: v.accuracy, f1: v.f1, ece: v.ece_p_same, d: v.decision_counts },
        ]),
      ),
      identity_mcnemar: detail.identity.mcnemar,
      category: Object.fromEntries(
        Object.entries(categoryResults).map(([k, v]) => [
          k,
          { acc: v.accuracy, f1: v.macro_f1, ece: v.ece },
        ]),
      ),
      category_mcnemar: detail.category.mcnemar,
    },
    null,
    1,
  ),
);
process.exit(0);
