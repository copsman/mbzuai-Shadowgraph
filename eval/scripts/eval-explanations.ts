/**
 * Response generation for edges (feedback): 30 edges, LLM sentence vs deterministic template.
 *  - automatic grounding: every quoted value/number/name in the LLM sentence occurs in the evidence;
 *  - blind ratings (correct yes/no per sentence, preference A/B/tie), unblinded with the stored key.
 */
import { wilson } from "@sg/core";
import { groundingCheck } from "@sg/ai";
import { existsSync } from "node:fs";
import path from "node:path";
import { ROOT, pct, readJson, writeMarkdown, writeResult } from "./lib";

interface Item {
  item_id: string;
  rule: string;
  source: string;
  target: string;
  evidence: unknown;
  explanation_A: string;
  explanation_B: string;
  key: { A: "llm" | "template"; B: "llm" | "template" };
}
interface Rating {
  item_id: string;
  A_correct: string;
  B_correct: string;
  preference: string;
}
const items = readJson<Item[]>("eval/data/samples/explanations.json");
const verified = existsSync(path.join(ROOT, "eval/data/gold/explanations.json"));
const A = new Map(
  readJson<Rating[]>(
    verified
      ? "eval/data/gold/explanations.json"
      : "eval/data/annotations/annotator_A/explanations.json",
  ).map((r) => [r.item_id, r]),
);
const B = verified
  ? A
  : new Map(
      readJson<Rating[]>("eval/data/annotations/annotator_B/explanations.json").map((r) => [
        r.item_id,
        r,
      ]),
    );
const source = verified ? "author-verified" : "provisional-ai-consensus";

let llmCorrect = 0,
  tplCorrect = 0,
  n = 0,
  prefLlm = 0,
  prefTpl = 0,
  ties = 0,
  excluded = 0;
for (const it of items) {
  const a = A.get(it.item_id)!;
  const b = B.get(it.item_id)!;
  const llmSide = it.key.A === "llm" ? "A" : "B";
  const tplSide = llmSide === "A" ? "B" : "A";
  const ok = (r: Rating, side: string) => (side === "A" ? r.A_correct : r.B_correct) === "yes";
  if (ok(a, llmSide) !== ok(b, llmSide) || ok(a, tplSide) !== ok(b, tplSide)) {
    excluded++;
    continue;
  }
  n++;
  if (ok(a, llmSide)) llmCorrect++;
  if (ok(a, tplSide)) tplCorrect++;
  const prefs = [a.preference, b.preference].map((p) =>
    p === "tie" ? "tie" : p === llmSide ? "llm" : "template",
  );
  const pref = prefs[0] === prefs[1] ? prefs[0] : "tie";
  if (pref === "llm") prefLlm++;
  else if (pref === "template") prefTpl++;
  else ties++;
}
// recomputed with the current checker (not the flag stored when the sample was drawn)
const grounded = items.filter(
  (i) =>
    groundingCheck(i.key.A === "llm" ? i.explanation_A : i.explanation_B, [
      i.evidence,
      i.source,
      i.target,
      i.rule,
    ]).grounded,
).length;
const detail = {
  label_source: source,
  n_items: items.length,
  n_rated: n,
  excluded_rater_disagreement: excluded,
  llm_grounded_auto: { k: grounded, ...wilson(grounded, items.length) },
  llm_rated_correct: { k: llmCorrect, ...wilson(llmCorrect, n) },
  template_rated_correct: { k: tplCorrect, ...wilson(tplCorrect, n) },
  preference: { llm: prefLlm, template: prefTpl, tie: ties },
};
writeResult("explanations", detail, {
  "explanations.grounded_rate": grounded / items.length,
  "explanations.rated_correct_rate": llmCorrect / Math.max(1, n),
});
writeMarkdown(
  "explanations",
  `# Edge explanations (labels: ${source})\n\nLLM sentences automatically grounded in the evidence: ${grounded}/${items.length} (${pct(grounded / items.length)}).\nRated correct: LLM ${llmCorrect}/${n} (${pct(llmCorrect / Math.max(1, n))}), template ${tplCorrect}/${n}.\nPreference: LLM ${prefLlm}, template ${prefTpl}, tie ${ties}.\n`,
);
console.log(JSON.stringify(detail));
