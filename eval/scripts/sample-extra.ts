/**
 * Extra evaluation samples drawn AFTER the first results (documented in docs/evaluation.md):
 *  - name_pairs_dev.json: 100 NEW blocked pairs (disjoint from the test sample, new seed) used only to
 *    develop/validate identity-resolution v2, so the original test sample is not used for tuning.
 *  - explanations.json: 30 non-generic edges stratified by rule, each with a template and an LLM explanation,
 *    shown to raters in random order (A/B) without saying which is which.
 */
import { writeFileSync } from "node:fs";
import { createModels, explainEdge, templateExplanation } from "@sg/ai";
import { jaroWinkler, mulberry32, stratifiedSample } from "@sg/core";
import { closeSql, edgeDetail, getSql } from "@sg/db";
import { blockedPairs, personContexts } from "../../apps/worker/src/commands/sample";
import { readJson } from "./lib";

const sql = getSql();
const test = readJson<{ person_a: number; person_b: number }[]>(
  "eval/data/samples/name_pairs.json",
);
const used = new Set(
  test.map((p) => `${Math.min(p.person_a, p.person_b)}|${Math.max(p.person_a, p.person_b)}`),
);
const pairs = (await blockedPairs(sql)).filter(
  (p) => !used.has(`${Math.min(p.a.id, p.b.id)}|${Math.max(p.a.id, p.b.id)}`),
);
const band = (x: number) => (x >= 0.9 ? "jw>=0.90" : x >= 0.8 ? "jw0.80-0.90" : "jw<0.80");
const picked = stratifiedSample(
  pairs.map((p) => ({ ...p, jw: jaroWinkler(p.a.name.norm, p.b.name.norm) })),
  (p) => band(p.jw),
  100,
  20261129,
  25,
);
const ctx = await personContexts(
  sql,
  picked.flatMap((p) => [p.a.id, p.b.id]),
);
writeFileSync(
  "eval/data/samples/name_pairs_dev.json",
  JSON.stringify(
    picked.map((p, i) => ({
      item_id: `ND${String(i + 1).padStart(3, "0")}`,
      person_a: p.a.id,
      person_b: p.b.id,
      stratum: band(p.jw),
      a: { value: p.a.value, seen_in: ctx.get(p.a.id) ?? [] },
      b: { value: p.b.value, seen_in: ctx.get(p.b.id) ?? [] },
    })),
    null,
    2,
  ) + "\n",
);

const edges = await sql<
  { id: number; rule: string }[]
>`select id::int, rule from edges where not generic order by id`;
const sample = stratifiedSample(edges, (e) => e.rule, 30, 20261130, 4);
const { llm } = createModels({ cacheDir: "eval/cache", sql: null });
const rand = mulberry32(99);
const items = [];
for (const [i, s] of sample.entries()) {
  const e = (await edgeDetail(sql, s.id))!;
  const gen = await explainEdge(e, llm);
  const template = templateExplanation(e);
  const llmFirst = rand() < 0.5;
  items.push({
    item_id: `EX${String(i + 1).padStart(3, "0")}`,
    edge_id: e.id,
    rule: e.rule,
    source: e.source_label,
    target: e.target_label,
    evidence: e.evidence,
    explanation_A: llmFirst ? gen.llm_text : template,
    explanation_B: llmFirst ? template : gen.llm_text,
    key: { A: llmFirst ? "llm" : "template", B: llmFirst ? "template" : "llm" },
    llm_grounded_auto: gen.grounded,
  });
}
writeFileSync("eval/data/samples/explanations.json", JSON.stringify(items, null, 2) + "\n");
// Raters get a blinded copy without the key or the automatic grounding result.
writeFileSync(
  "eval/data/samples/explanations_blind.json",
  JSON.stringify(
    items.map(({ key: _k, llm_grounded_auto: _g, ...rest }) => rest),
    null,
    2,
  ) + "\n",
);
console.log({
  dev_pairs: picked.length,
  explanations: items.length,
  llm_grounded: items.filter((x) => x.llm_grounded_auto).length,
});
await closeSql();
process.exit(0);
