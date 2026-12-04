/**
 * NL-to-SQL results without the test questions that overlap the prompt's few-shot examples (post-hoc).
 * Reads eval/results/nl2sql.json (written by eval-nl2sql from replayed calls) and the overlap list
 * eval/data/nl2sql/fewshot_overlap.json; makes no model call. Reports every configuration on the overlapping and the
 * clean questions, plus a broader sensitivity list, so the few-shot gain can be read on questions it was not shown.
 * It also reports the held-out examples (FEW_SHOT_HELDOUT) on all 30 questions, with paired exact McNemar tests, and
 * which test questions the mechanical overlap rule (overlap.ts) flags for each example set.
 */
import { FEW_SHOT, FEW_SHOT_HELDOUT } from "@sg/ai";
import { mcnemarExact, wilson } from "@sg/core";
import { discordant, subsetCorrect } from "./benchLib";
import { pct, readJson, writeMarkdown, writeResult } from "./lib";
import { findOverlaps, type TestQuestion } from "./overlap";

type Q = { id: string; correct: boolean };
const res = readJson<{ main_config: string; per_question: Record<string, Q[]> }>(
  "eval/results/nl2sql.json",
);
const list = readJson<{ overlap: { id: string }[]; broader: { id: string }[] }>(
  "eval/data/nl2sql/fewshot_overlap.json",
);
const overlap = new Set(list.overlap.map((x) => x.id));
const broad = new Set([...overlap, ...list.broader.map((x) => x.id)]);
const configs = Object.fromEntries(
  Object.entries(res.per_question).map(([name, qs]) => {
    const clean = subsetCorrect(qs, overlap, "out");
    const strict = subsetCorrect(qs, broad, "out");
    return [
      name,
      {
        all: subsetCorrect(qs, new Set(), "out"),
        overlapping: subsetCorrect(qs, overlap, "in"),
        clean: { ...clean, ...wilson(clean.k, clean.n) },
        clean_broad: { ...strict, ...wilson(strict.k, strict.n) },
      },
    ];
  }),
);
const main = configs[res.main_config]!;
const zero = configs["zero-shot"]!;

const questions = readJson<TestQuestion[]>("eval/data/nl2sql/questions.json");
const flagged = (examples: readonly { q: string; sql: string }[]) =>
  [...new Set(findOverlaps(examples, questions).map((h) => h.id))].sort();
const correct = (name: string) => {
  const byId = new Map(res.per_question[name]!.map((q) => [q.id, q.correct]));
  return questions.map((q) => byId.get(q.id) === true);
};
/** b: questions only `a` answers; c: only `b` answers; exact two-sided McNemar p. */
const paired = (a: string, b: string) => {
  const d = discordant(correct(a), correct(b));
  return { b: d.b, c: d.c, p: mcnemarExact(d.b, d.c) };
};
const HELD = "held-out few-shot+retry";
const held = configs[HELD];
const heldout = held
  ? {
      config: HELD,
      all: { ...held.all, ...wilson(held.all.k, held.all.n) },
      clean: held.clean,
      vs_zero_shot: paired(HELD, "zero-shot"),
      vs_main: paired(HELD, res.main_config),
      flagged_by_rule: { production: flagged(FEW_SHOT), heldout: flagged(FEW_SHOT_HELDOUT) },
    }
  : null;
writeResult(
  "nl2sql_overlap",
  {
    method:
      "post-hoc: test questions that closely match a few-shot example are set aside (eval/data/nl2sql/fewshot_overlap.json); 'clean_broad' also sets aside questions sharing an example's pattern",
    main_config: res.main_config,
    overlapping_ids: [...overlap],
    broader_ids: [...broad].filter((id) => !overlap.has(id)),
    configs,
    heldout,
  },
  {
    "nl2sql.clean.execution_accuracy": main.clean.p,
    "nl2sql.clean.zero_shot_accuracy": zero.clean.p,
  },
);
const row = (name: string, c: (typeof configs)[string]) =>
  `| ${name} | ${c.all.k}/${c.all.n} | ${c.overlapping.k}/${c.overlapping.n} | ${c.clean.k}/${c.clean.n} = ${pct(c.clean.p)} | ${c.clean_broad.k}/${c.clean_broad.n} = ${pct(c.clean_broad.p)} |`;
writeMarkdown(
  "nl2sql_overlap",
  `# NL-to-SQL without questions that overlap the few-shot examples (post-hoc)\n\n${overlap.size} of the 30 test questions closely match an example in the SQL prompt (${[...overlap].join(", ")}). On the ${main.clean.n} others, the main configuration (${res.main_config}) answers ${main.clean.k} correctly (${pct(main.clean.p)}, 95% CI ${pct(main.clean.lo)}–${pct(main.clean.hi)}), against ${zero.clean.k} for zero-shot (${pct(zero.clean.p)}). The broader list also sets aside ${broad.size - overlap.size} questions that share an example's pattern.\n\n| Configuration | All | Overlapping | Clean | Clean (broader list) |\n|---|---|---|---|---|\n${Object.entries(
    configs,
  )
    .map(([k, v]) => row(k, v))
    .join("\n")}\n${
    heldout
      ? `\n## Held-out examples\n\nWith eight examples that overlap no test question (\`FEW_SHOT_HELDOUT\`), ${HELD} answers ${heldout.all.k} of ${heldout.all.n} (${pct(heldout.all.p)}, 95% CI ${pct(heldout.all.lo)}–${pct(heldout.all.hi)}). Against zero-shot it answers ${heldout.vs_zero_shot.b} questions zero-shot misses and misses ${heldout.vs_zero_shot.c} that zero-shot answers (exact McNemar p = ${heldout.vs_zero_shot.p.toFixed(2)}); against ${res.main_config} with the production examples, ${heldout.vs_main.b} and ${heldout.vs_main.c} (p = ${heldout.vs_main.p.toFixed(2)}).\n\nThe mechanical overlap rule (\`eval/scripts/overlap.ts\`) flags ${heldout.flagged_by_rule.production.length} test questions for the production examples (${heldout.flagged_by_rule.production.join(", ")}) and ${heldout.flagged_by_rule.heldout.length} for the held-out examples.\n`
      : ""
  }`,
);
console.log({ main: main.clean, zero: zero.clean, heldout: heldout?.all });
