/**
 * NL-to-SQL results without the test questions that overlap the prompt's few-shot examples (post-hoc).
 * Reads eval/results/nl2sql.json (written by eval-nl2sql from replayed calls) and the overlap list
 * eval/data/nl2sql/fewshot_overlap.json; makes no model call. Reports every configuration on the overlapping and the
 * clean questions, plus a broader sensitivity list, so the few-shot gain can be read on questions it was not shown.
 */
import { wilson } from "@sg/core";
import { subsetCorrect } from "./benchLib";
import { pct, readJson, writeMarkdown, writeResult } from "./lib";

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
writeResult(
  "nl2sql_overlap",
  {
    method:
      "post-hoc: test questions that closely match a few-shot example are set aside (eval/data/nl2sql/fewshot_overlap.json); 'clean_broad' also sets aside questions sharing an example's pattern",
    main_config: res.main_config,
    overlapping_ids: [...overlap],
    broader_ids: [...broad].filter((id) => !overlap.has(id)),
    configs,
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
    .join("\n")}\n`,
);
console.log({ main: main.clean, zero: zero.clean });
