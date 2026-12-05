/**
 * The author's blind spot-check of the AI pre-annotations (see authorCheck.ts and docs/evaluation.md): agreement
 * of the author with the AI consensus on a random sample of agreed items, how the disagreements were decided, and
 * the NL-to-SQL gold answers the author confirmed. Skipped until eval/data/checked/ exists.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { wilson } from "@sg/core";
import { summarizeCheck, type LabelRow } from "./authorCheck";
import { ROOT, pct, readJson, writeMarkdown, writeResult } from "./lib";

const KINDS = ["links", "name_pairs", "files"] as const;
if (!KINDS.some((k) => existsSync(path.join(ROOT, `eval/data/checked/${k}.json`)))) {
  console.log("no author check yet (eval/data/checked/)");
  process.exit(0);
}
const byKind = Object.fromEntries(
  KINDS.filter((k) => existsSync(path.join(ROOT, `eval/data/checked/${k}.json`))).map((k) => [
    k,
    summarizeCheck(
      readJson<LabelRow[]>(`eval/data/annotations/annotator_A/${k}.json`),
      readJson<LabelRow[]>(`eval/data/annotations/annotator_B/${k}.json`),
      readJson<LabelRow[]>(`eval/data/checked/${k}.json`),
    ),
  ]),
);
const agreedN = Object.values(byKind).reduce((s, x) => s + x.agreed.n, 0);
const agrees = Object.values(byKind).reduce((s, x) => s + x.agreed.author_agrees, 0);
const overall = { n: agreedN, author_agrees: agrees, ...wilson(agrees, agreedN) };
// The later item-by-item verification (import_verified.py) decides the gold queries; this check only measures.
const verifiedNl2sql = existsSync(path.join(ROOT, "eval/results/nl2sql_gold_verification.json"))
  ? readJson<{ n: number; confirmed: number; corrected: string[] }>(
      "eval/results/nl2sql_gold_verification.json",
    )
  : null;
const nl2sqlFile = "eval/data/checked/nl2sql_gold.json";
const nl2sql = existsSync(path.join(ROOT, nl2sqlFile))
  ? (() => {
      const rows =
        readJson<{ id: string; gold_ok: string; gold_sql_fixed?: string | null }[]>(nl2sqlFile);
      return {
        n: rows.length,
        confirmed: rows.filter((r) => r.gold_ok === "yes").length,
        wrong: rows.filter((r) => r.gold_ok !== "yes").map((r) => r.id),
      };
    })()
  : null;

writeResult(
  "author_check",
  {
    method: "blind re-labelling of a seeded random sample (eval/data/samples/author_check.json)",
    overall,
    byKind,
    nl2sql,
    nl2sql_verified: verifiedNl2sql,
  },
  { "labels.author_check.agreement_rate": overall.p },
);
const line = (k: string) => {
  const s = byKind[k]!;
  return `| ${k} | ${s.agreed.author_agrees}/${s.agreed.n} (${pct(s.agreed.rate)}) | ${s.disagreements.decided}/${s.disagreements.n} | ${s.changed.map((c) => `${c.item_id}: ${c.ai}→${c.author}`).join("; ") || "—"} |`;
};
writeMarkdown(
  "author_check",
  `# Author spot-check of the AI labels (blind)\n\nThe author re-labelled a seeded random sample of items both AI annotators agreed on, plus every item they disagreed on, without seeing the AI labels.\n\n| Kind | Author agrees with AI consensus | Disagreements decided | Changed agreed labels |\n|---|---|---|---|\n${Object.keys(byKind).map(line).join("\n")}\n\nOverall agreement on the agreed sample: ${overall.author_agrees}/${overall.n} = ${pct(overall.p)} (95% CI ${pct(overall.lo)}–${pct(overall.hi)}).${nl2sql ? `\n\nNL-to-SQL gold answers confirmed by the author in this blind check: ${nl2sql.confirmed}/${nl2sql.n}${nl2sql.wrong.length ? ` (flagged: ${nl2sql.wrong.join(", ")})` : ""}.` : ""}${verifiedNl2sql ? ` In the later item-by-item verification of all ${verifiedNl2sql.n} gold queries, which decides the gold, the author confirmed ${verifiedNl2sql.confirmed}${verifiedNl2sql.corrected.length ? ` and corrected ${verifiedNl2sql.corrected.join(", ")}` : ""}.` : ""}\n`,
);
console.log(JSON.stringify(overall));
