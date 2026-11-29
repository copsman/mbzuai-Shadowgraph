/** Link quality (proposal: 100 sampled links judged, >=80% valid), overall and by rule, with Wilson CIs. */
import { wilson } from "@sg/core";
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
writeResult(
  "links",
  {
    label_source: gold.source,
    excluded: gold.excluded,
    n: judged.length,
    valid: valid.length,
    overall,
    by_rule: byRule,
  },
  { "links.valid_rate": overall.p },
);
writeMarkdown(
  "links",
  `# Link quality (labels: ${gold.source})\n\n${valid.length}/${judged.length} valid = ${pct(overall.p)} (95% CI ${pct(overall.lo)}–${pct(overall.hi)}).\n\n| Rule | n | Valid |\n|---|---|---|\n${Object.entries(
    byRule,
  )
    .map(([r, v]) => `| ${r} | ${v.n} | ${pct(v.p)} |`)
    .join("\n")}\n`,
);
console.log(overall);
