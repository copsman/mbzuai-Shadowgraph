/**
 * Latency and cost of the AI components, measured with LIVE API calls and no cache (machine/network
 * dependent; not part of the replayable results). 20 identity pairs, 20 files, 10 questions, 10 explanations.
 */
import { ask, createModels, explainEdge, type CategoryInput } from "@sg/ai";
import { percentile } from "@sg/core";
import { closeSql, edgeDetail, getSql, readonlyExecutor } from "@sg/db";
import { readJson, writeMarkdown, writeResult } from "./lib";

const { models, jev, llm, log } = createModels({
  cacheDir: null,
  sql: null,
  config: {
    JEV_API_KEY: process.env.JEV_API_KEY,
    JEV_MODEL: "jev-1.14.0",
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    OPENAI_MODEL: process.env.OPENAI_MODEL ?? "gpt-5.4-mini-2026-03-17",
    AI_CACHE_MODE: "live",
  },
});
const pairs = readJson<
  { a: { value: string; seen_in: string[] }; b: { value: string; seen_in: string[] } }[]
>("eval/data/samples/name_pairs.json").slice(0, 20);
const files = readJson<{ metadata: CategoryInput }[]>("eval/data/samples/files.json").slice(0, 20);
const questions = readJson<{ question: string }[]>("eval/data/nl2sql/questions.json").filter(
  (_, i) => i % 3 === 0,
);
const explain = readJson<{ edge_id: number }[]>("eval/data/samples/explanations.json").slice(0, 10);
const e2e: Record<string, number[]> = {
  "identity (jev-v2)": [],
  "identity (gpt)": [],
  "category (jev)": [],
  "category (gpt)": [],
  "ask (end-to-end)": [],
  "explain (gpt)": [],
};
const time = async (k: string, f: () => Promise<unknown>) => {
  const t0 = performance.now();
  await f();
  e2e[k]!.push(performance.now() - t0);
};
for (const p of pairs) {
  await time("identity (jev-v2)", () => models["jev-v2"].samePerson(p));
  await time("identity (gpt)", () => models.gpt.samePerson(p));
}
for (const f of files) {
  await time("category (jev)", () => models.jev.categorize(f.metadata));
  await time("category (gpt)", () => models.gpt.categorize(f.metadata));
}
const ro = readonlyExecutor(
  process.env.DATABASE_URL_READONLY ??
    "postgres://sg_readonly:sg-readonly-local@localhost:54329/shadowgraph",
);
for (const q of questions)
  await time("ask (end-to-end)", () => ask(q.question, { jev, llm, execute: ro }));
for (const x of explain) {
  const e = (await edgeDetail(getSql(), x.edge_id))!;
  await time("explain (gpt)", () => explainEdge(e, llm));
}
const byTask = Object.fromEntries(
  Object.entries(e2e).map(([k, xs]) => [
    k,
    {
      n: xs.length,
      p50_ms: Math.round(percentile(xs, 0.5)),
      p95_ms: Math.round(percentile(xs, 0.95)),
    },
  ]),
);
const cost = Object.fromEntries(
  [...new Set(log.records.map((r) => r.model))].map((m) => {
    const rs = log.records.filter((r) => r.model === m);
    return [
      m,
      {
        calls: rs.length,
        usd_per_1000_calls: (rs.reduce((s, r) => s + (r.cost_usd ?? 0), 0) / rs.length) * 1000,
        mean_input_tokens: rs.reduce((s, r) => s + (r.input_tokens ?? 0), 0) / rs.length,
      },
    ];
  }),
);
writeResult("latency_cost", {
  measured_at: new Date().toISOString(),
  note: "live calls from the development sandbox (Europe/US network); OpenAI prices are list-price estimates",
  latency: byTask,
  cost,
});
writeMarkdown(
  "latency_cost",
  `# Latency and cost (live)\n\n| Task | n | p50 ms | p95 ms |\n|---|---|---|---|\n${Object.entries(
    byTask,
  )
    .map(([k, v]) => `| ${k} | ${v.n} | ${v.p50_ms} | ${v.p95_ms} |`)
    .join(
      "\n",
    )}\n\n| Model | Calls | USD per 1,000 calls | Mean input tokens |\n|---|---|---|---|\n${Object.entries(
    cost,
  )
    .map(
      ([k, v]) =>
        `| ${k} | ${v.calls} | ${v.usd_per_1000_calls.toFixed(3)} | ${v.mean_input_tokens.toFixed(0)} |`,
    )
    .join("\n")}\n`,
);
console.log(JSON.stringify(byTask), JSON.stringify(cost));
await closeSql();
process.exit(0);
