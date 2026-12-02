/**
 * Grounding of the new AI text (US-17, US-20 – US-24); protocol in docs/evaluation.md ("v1.2 feature benchmarks",
 * post-hoc criteria). Measures the RAW model output, before any fallback to the template:
 *  - graph explanations: the one-hop neighbourhood of 30 sampled files, grouped by the workspace's seeded Louvain,
 *    exactly as "Explain what I see" sends it;
 *  - case summaries: the 50 level-A leak traces of the leak test sample.
 * Model calls go through the record/replay cache (eval/cache), so CI reproduces the numbers without keys.
 *
 * --confirm: the confirmation run added after the first results: 30 new views (graph_views_confirm) and the case
 * summaries of the 25 leak development sources (level A), none of which any grounding benchmark had used.
 *
 *   AI_CACHE_MODE=auto NODE_USE_ENV_PROXY=1 pnpm eval:graph-ai [--confirm]   (record once, with OPENAI_API_KEY)
 *   AI_CACHE_MODE=replay pnpm eval:graph-ai [--confirm]                      (replay)
 */
import { buildGraphFacts, createModels, explainGraph, summarizeCase } from "@sg/ai";
import { leakCaseFacts, mulberry32, traceLeak, wilson, type CandidateFile } from "@sg/core";
import {
  closeSql,
  expandNodes,
  getSql,
  leakCandidates,
  leakInputFromFile,
  peopleOnFiles,
  subgraph,
} from "@sg/db";
import { analyse, buildGraph } from "../../apps/web/src/lib/graph/analysis";
import { makeLeak, rate } from "./benchLib";
import { pct, readJson, writeMarkdown, writeResult } from "./lib";

const confirm = process.argv.includes("--confirm");
const name = confirm ? "graph_ai_confirm" : "graph_ai";
const suffix = confirm ? "_confirm" : "";
const sql = getSql();
const { llm } = createModels({ cacheDir: "eval/cache", sql: null });

// Graph explanations
const views = readJson<{ seed: number; items: { file_id: number }[] }>(
  `eval/data/samples/graph_views${suffix}.json`,
);
const graphRows = [];
for (const v of views.items) {
  const start = `file:${v.file_id}`;
  const shown = await expandNodes(sql, [start]); // the workspace default: generic links hidden
  const keys = [...new Set([start, ...shown.nodes.map((n) => n.id)])];
  const { communities } = analyse(buildGraph(shown.nodes, shown.edges));
  const g = await subgraph(sql, keys, { includeGeneric: true });
  const visible = new Set(shown.edges.map((e) => e.id));
  const facts = buildGraphFacts(
    g.nodes,
    g.edges.filter((e) => visible.has(e.id)),
    communities,
  );
  const r = await explainGraph(facts, llm);
  graphRows.push({
    file_id: v.file_id,
    nodes: facts.counts.files + facts.counts.people + facts.counts.software + facts.counts.devices,
    links: facts.counts.links,
    model_used: facts.counts.links > 0, // explainGraph asks the model only when the view has links
    grounded: r.grounded,
    unsupported: r.unsupported,
    groups: facts.groups.length,
    groups_named_by_model: r.groups.filter((x) => x.source !== "template").length,
  });
}

// Case summaries of the level-A leak traces (test sample)
const leaks = readJson<{ seed: number; items: { file_id: number; sha256: string }[] }>(
  `eval/data/samples/leak_${confirm ? "dev" : "test"}.json`,
);
const caseRows = [];
for (const it of leaks.items) {
  const src = await leakInputFromFile(sql, it.file_id);
  if (!src) throw new Error(`sample item ${it.file_id} cannot be resolved`);
  // the same generator as eval-leak.ts for level A (index 0)
  const leak = makeLeak(
    { ...src, id: it.file_id, sha256: it.sha256 } as CandidateFile,
    "A",
    mulberry32(leaks.seed + it.file_id * 3),
  );
  const candidates = await leakCandidates(sql, leak);
  const people = await peopleOnFiles(
    sql,
    candidates.map((c) => c.id),
  );
  const facts = leakCaseFacts(leak.title || src.file_name, traceLeak(leak, candidates, people));
  const r = await summarizeCase(facts, llm);
  caseRows.push({
    file_id: it.file_id,
    leads: facts.leads.length,
    model_used: facts.leads.length > 0,
    grounded: r.grounded,
    unsupported: r.unsupported,
  });
}

const used = <T extends { model_used: boolean }>(rows: T[]) => rows.filter((r) => r.model_used);
const ci = (xs: boolean[]) => {
  const r = rate(xs);
  return { ...r, ...wilson(r.k, r.n) };
};
const graphGrounded = ci(used(graphRows).map((r) => r.grounded));
const caseGrounded = ci(used(caseRows).map((r) => r.grounded));
const groupNames = (() => {
  const total = graphRows.reduce((s, r) => s + (r.model_used ? r.groups : 0), 0);
  const named = graphRows.reduce((s, r) => s + (r.model_used ? r.groups_named_by_model : 0), 0);
  return { k: named, n: total, p: total ? named / total : 0 };
})();

writeResult(
  name,
  {
    model: llm.model,
    graph: {
      sample: { seed: views.seed, n: graphRows.length },
      grounded: graphGrounded,
      group_names: groupNames,
      rows: graphRows,
    },
    cases: {
      sample: { seed: leaks.seed, n: caseRows.length, level: "A" },
      grounded: caseGrounded,
      rows: caseRows,
    },
  },
  {
    [`graph.summary_grounded_rate${suffix}`]: graphGrounded.p,
    [`graph.group_names_accepted_rate${suffix}`]: groupNames.p,
    [`cases.summary_grounded_rate${suffix}`]: caseGrounded.p,
  },
);
const failures = [...graphRows, ...caseRows].filter((r) => r.model_used && !r.grounded);
writeMarkdown(
  name,
  `# Grounding of the new AI text (post-hoc${confirm ? ", confirmation sample" : ""})

Model: \`${llm.model}\`. The rate counts **raw model outputs** that pass \`groundingCheck\` before any fallback.
In the app, an ungrounded text is replaced by the template.

| Text | Model outputs | Grounded | Rate [95% CI] |
|---|---|---|---|
| Graph explanations (${graphRows.length} views, seed ${views.seed}) | ${graphGrounded.n} | ${graphGrounded.k} | ${pct(graphGrounded.p)} [${pct(graphGrounded.lo)}, ${pct(graphGrounded.hi)}] |
| Case summaries (${caseRows.length} level-A leak traces, seed ${leaks.seed}) | ${caseGrounded.n} | ${caseGrounded.k} | ${pct(caseGrounded.p)} [${pct(caseGrounded.lo)}, ${pct(caseGrounded.hi)}] |

Group names proposed by the model and accepted by \`groupNameGrounded\`: ${groupNames.k}/${groupNames.n}
(${pct(groupNames.p)}); the others fall back to template names.

${failures.length ? `## Ungrounded outputs\n\n${failures.map((f) => `- file ${f.file_id}: unsupported ${f.unsupported.map((u) => `\`${u}\``).join(", ")}`).join("\n")}` : "No ungrounded outputs."}
`,
);
console.log(
  `${name}: graph grounded ${pct(graphGrounded.p)} (${graphGrounded.k}/${graphGrounded.n}), cases ${pct(caseGrounded.p)} (${caseGrounded.k}/${caseGrounded.n}), group names ${pct(groupNames.p)}`,
);
await closeSql();
