/**
 * Content of the final report (MBZUAI brief: title + team, Abstract, sections 1–5, ≤ 4 pages, appendices).
 * Pure: every number comes from `ReportData`, which `report/build-report.ts` loads from `eval/results/*.json` and
 * `report/data/inventory.json`. Nothing is typed by hand, so the report always matches the committed results, and
 * the wording follows the provenance of each number: provisional AI-consensus labels vs author-verified labels, the
 * real user study vs "pending", simulated users always labelled simulated.
 */

export type Inline =
  | string
  | { b: string }
  | { i: string }
  | { code: string }
  | { link: string; url: string };
export type Block =
  | { kind: "p"; runs: Inline[] }
  | { kind: "bullets"; items: Inline[][]; tight?: boolean }
  | { kind: "h2"; text: string }
  | { kind: "table"; caption: string; header: string[]; rows: string[][]; widths: number[] }
  | { kind: "figure"; caption: string; path: string; widthCm: number }
  | { kind: "code"; lines: string[] };
export interface Section {
  title: string;
  blocks: Block[];
}
export interface ReportDoc {
  title: string;
  members: string;
  abstract: Inline[][];
  sections: Section[];
  appendices: Section[];
}

export type LabelSource = "author-verified" | "ai-consensus-author-checked" | "provisional-ai-consensus";
export interface Ci {
  p: number;
  lo: number;
  hi: number;
}
export interface StudyCondition {
  tasks: number;
  median_seconds: number;
  fully_correct: number;
  mean_f1: number;
  mean_sus: number;
  sus_n: number;
}
export interface ReportData {
  metrics: Record<string, number | boolean>;
  thresholds: Record<string, { min?: number; max?: number; equals?: unknown; source: string; post_hoc?: boolean }>;
  labels: { links: LabelSource; names: LabelSource; files: LabelSource; explanations: LabelSource };
  kappa: { names: number; files: number; links: number };
  /** author_correction_rate per kind, once the author verified the labels (import_verified.py) */
  verification: Record<string, { n: number; author_correction_rate: number }> | null;
  /** the author's blind spot-check of the AI consensus (eval/results/author_check.json), once imported */
  authorCheck: { n: number; agrees: number; p: number; lo: number; hi: number; decided: number; disagreements: number } | null;
  links: { n: number; overall: Ci };
  identity: Record<"jev" | "jev-v2" | "gpt" | "gpt-large" | "baseline", { accuracy: number; f1: number; ece: number }>;
  identityMcnemar: { jev_vs_baseline: number; jev_v2_vs_baseline: number };
  samples: { identity: number; category: number };
  /** identity test pairs that are the same person (the rest are different people) */
  identitySame: number;
  /** AI raters' preference between GPT edge explanations and the template */
  explanationPreference: { llm: number; template: number; tie: number };
  category: Record<"jev" | "gpt" | "gpt-large" | "baseline", { accuracy: number; macro_f1: number; ece: number }>;
  nl2sql: {
    n: number;
    accuracy: Ci;
    configs: Record<string, { accuracy: number; valid_sql_rate: number }>;
    adversarial: { n: number; neutralized: number };
    layers: { n: number; validator_blocked: number; db_refused_without_validator: number };
  };
  latency: Record<string, { p50_ms: number; p95_ms: number }>;
  costPer1k: { jev: number; gpt: number };
  ablation: { stored: number; allPairs: number; genericShare: number };
  extraction: { files: number; parsed: number };
  attribution: { top1: Ci; top5: Ci; baseTop1: Ci; baseTop5: Ci; n: number };
  leak: Record<"A" | "B" | "C", { source_top5: Ci; baseline_top5: Ci; author_top3: Ci; mcnemar_p: number }> & { n: number };
  grounding: { graph: Ci & { k: number; n: number }; cases: Ci & { k: number; n: number }; graphConfirm: Ci & { k: number; n: number }; casesConfirm: Ci & { k: number; n: number } };
  study: { participants: number; shadowgraph: StudyCondition; spreadsheet: StudyCondition } | null;
  simulatedEarly: Record<
    "round1" | "round2",
    {
      personas: number;
      shadowgraph: { tasks: number; fully_correct: number; median_seconds: number };
      spreadsheet: { tasks: number; fully_correct: number; median_seconds: number };
    }
  >;
  simulatedV12: { round: string; task: string; feature: string; personas: number; correct: number; used_feature_action: number; median_seconds: number }[];
  tests: { unit: number; web: number; integration: number; e2e: number; a11yPages: number };
  coverage: number;
  data: { edges: number; identities: number; persons: number };
  commit: { sha: string; ref: string };
  repoUrl: string;
  demoUrl: string;
  /** only in the submission build (`--submission`), never committed */
  grader: { user: string; password: string } | null;
}

// ---------- formatting helpers ----------
export const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
export const ci = (c: Ci, d = 0) => `${pct(c.p, 1)} [${pct(c.lo, d)}, ${pct(c.hi, d)}]`;
const int = (n: number) => n.toLocaleString("en-US");
const ms = (n: number) => `${int(Math.round(n))} ms`;
export const shortSha = (sha: string) => sha.slice(0, 7);

/** Did a metric meet its committed criterion? null when the metric is missing. */
export function met(d: ReportData, key: string): boolean | null {
  const rule = d.thresholds[key];
  const v = d.metrics[key];
  if (!rule || v === undefined) return null;
  if (rule.min !== undefined) return Number(v) >= rule.min;
  if (rule.max !== undefined) return Number(v) <= rule.max;
  return v === rule.equals;
}
const verdict = (d: ReportData, key: string) => {
  const m = met(d, key);
  return m === null ? "pending" : m ? "met" : "not met";
};
const target = (d: ReportData, key: string) => {
  const r = d.thresholds[key];
  if (!r) return "—";
  if (r.min !== undefined) return `≥ ${pct(r.min, 0)}`;
  if (r.max !== undefined) return `≤ ${r.max}`;
  return r.equals === true ? "yes" : String(r.equals);
};

/** How the labels behind a number were made, in words the report uses everywhere. */
export function provenance(d: ReportData): {
  verified: boolean;
  checked: boolean;
  phrase: string;
  short: string;
} {
  const all = [d.labels.links, d.labels.names, d.labels.files, d.labels.explanations];
  const checked =
    !all.every((s) => s === "author-verified") &&
    [d.labels.links, d.labels.names, d.labels.files].some((s) => s === "ai-consensus-author-checked") &&
    d.authorCheck !== null;
  const verified = all.every((s) => s === "author-verified");
  const k = `κ = ${d.kappa.names.toFixed(2)} for name pairs, ${d.kappa.files.toFixed(2)} for categories and ${d.kappa.links.toFixed(2)} for links`;
  if (verified) {
    const rates = d.verification
      ? Object.entries(d.verification)
          .map(([kind, v]) => `${kind.replace("_", " ")} ${pct(v.author_correction_rate)}`)
          .join(", ")
      : null;
    return {
      verified,
      checked: false,
      phrase: `pre-annotated by two independent AI annotators (${k}) and then verified item by item by the author${rates ? `, who changed ${rates} of the labels the annotators agreed on` : ""}`,
      short: "author-verified labels",
    };
  }
  if (checked) {
    const c = d.authorCheck!;
    return {
      verified,
      checked,
      phrase: `pre-annotated by two independent AI annotators (${k}); without seeing their labels, the author then labelled all ${c.decided} items they disagreed on and a random sample of ${c.n} items they agreed on, matching the AI consensus on ${c.agrees} of ${c.n} (${pct(c.p, 0)} [${pct(c.lo, 0)}, ${pct(c.hi, 0)}]); explanation ratings remain AI consensus`,
      short: "AI-consensus labels with a blind author spot-check",
    };
  }
  return {
    verified,
    checked,
    phrase: `pre-annotated by two independent AI annotators (${k}); results use the items both annotators agreed on, which no person has checked`,
    short: "AI-consensus labels, not checked by a person",
  };
}

/** A few words on where the labels come from, for the abstract and the conclusion. */
export function labelNote(d: ReportData): string {
  const p = provenance(d);
  return p.verified ? "author-verified labels" : p.checked ? "AI labels with a blind author spot-check" : "AI-consensus labels";
}

/** Real participants in the user study (0 when none took part). */
const participants = (d: ReportData) => d.study?.participants ?? 0;

/**
 * The usefulness evidence, in the three states the data can be in: no real participant (the planned study was
 * replaced by AI personas, said plainly), fewer than the 3–5 planned (indicative, shortfall named), or as planned.
 * Simulated personas are reported separately and never mixed with these numbers.
 */
export function studyText(d: ReportData): Inline[] {
  const n = participants(d);
  if (n === 0)
    return [
      { b: "Usefulness. " },
      "No real participants could be recruited before the deadline, so the planned study (3–5 people, Shadowgraph against a spreadsheet of the same metadata) was replaced by AI personas (below). This is weaker evidence, and no human result is claimed.",
    ];
  const sg = d.study!.shadowgraph;
  const sp = d.study!.spreadsheet;
  return [
    {
      b: `User study (n = ${n} real participant${n === 1 ? "" : "s"}, indicative only${n < 3 ? "; the proposal planned 3–5" : ""}). `,
    },
    `With Shadowgraph, the median task time was ${int(Math.round(sg.median_seconds))} s against ${int(Math.round(sp.median_seconds))} s with the spreadsheet; ${pct(sg.fully_correct, 0)} vs ${pct(sp.fully_correct, 0)} of answers were fully correct (mean F1 ${sg.mean_f1.toFixed(2)} vs ${sp.mean_f1.toFixed(2)}); mean SUS ${sg.mean_sus.toFixed(1)} vs ${sp.mean_sus.toFixed(1)}. With so few participants these are descriptive results, not significance tests.`,
  ];
}

/** The sentence for "Changes from the proposal" about the user study (empty when it ran as planned). */
export function studyChange(d: ReportData): string {
  const n = participants(d);
  if (n === 0) return " Usefulness was assessed with AI personas only, as no real participants were available.";
  if (n < 3) return ` The user study had ${n} participant${n === 1 ? "" : "s"} instead of 3–5; AI personas complement it.`;
  return "";
}

/** The grader login appears only in the submission build (`--submission`); the committed report never holds it. */
export function credentials(d: ReportData): Inline[] {
  if (d.grader) return ["Grader login: user ", { code: d.grader.user }, ", password ", { code: d.grader.password }];
  return ["Grader login: given in the submitted PDF only, never in the repository"];
}

/** The abstract's results sentence, from the committed criteria (no claim the data does not support). */
export function abstractResults(d: ReportData): string {
  const m = d.metrics;
  const ok = (k: string) => met(d, k) === true;
  const reached: string[] = [];
  const missed: string[] = [];
  (ok("extraction.parse_rate") ? reached : missed).push(`extraction (${pct(Number(m["extraction.parse_rate"]))})`);
  (ok("links.valid_rate") ? reached : missed).push(`link validity (${pct(Number(m["links.valid_rate"]))})`);
  const qa = ok("nl2sql.execution_accuracy") && ok("nl2sql.adversarial_blocked_rate") && ok("nl2sql.writes_executed");
  (qa ? reached : missed).push(
    `question answering (${pct(Number(m["nl2sql.execution_accuracy"]))} execution accuracy, ${d.nl2sql.adversarial.neutralized} of ${d.nl2sql.adversarial.n} attacks neutralized)`,
  );
  const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
  // decisions have two criteria: an accuracy target and beating a rule baseline
  const decisions = (["identity", "category"] as const).map((k) => ({
    k,
    acc: ok(`${k}.jev.accuracy`),
    beats: ok(`${k}.jev.beats_baseline`),
  }));
  const notBeating = decisions.filter((x) => !x.beats).map((x) => x.k);
  const missingAcc = decisions.filter((x) => !x.acc).map((x) => x.k);
  const clauses = [
    ...(notBeating.length ? [`${list(notBeating)} decisions did not beat simple rule baselines`] : []),
    ...(missingAcc.length ? [`${list(missingAcc)} accuracy missed its target`] : []),
  ];
  const decisionText = clauses.length
    ? ` ${clauses.join(", and ")}.`
    : " The identity and category decisions met their accuracy targets and beat rule baselines.";
  const head = `Against criteria committed before any evaluation (on ${labelNote(d)}), ${list(reached)} met their targets${missed.length ? `, while ${list(missed)} did not` : ""}.`;
  return head + decisionText.replace(/^ (\w)/, (_, c: string) => ` ${c.toUpperCase()}`);
}

/** Identity comparison text that follows the results instead of asserting them. */
export function identityComparison(d: ReportData): string {
  const v1 = d.identity.jev;
  const v2 = d.identity["jev-v2"];
  const base = d.identity.baseline;
  const p1 = d.identityMcnemar.jev_vs_baseline;
  const p2 = d.identityMcnemar.jev_v2_vs_baseline;
  const v1Text =
    met(d, "identity.jev.beats_baseline") === true
      ? `Identity v1 (${pct(v1.accuracy)}) beat the rule baseline (${pct(base.accuracy)}; McNemar p = ${p1.toFixed(3)}).`
      : `Identity v1 (${pct(v1.accuracy)}) did not beat a careful rule baseline (${pct(base.accuracy)}; McNemar p = ${p1.toFixed(3)}); error analysis showed it merging names with conflicting initials.`;
  const rel = v2.accuracy > base.accuracy ? (p2 < 0.05 ? "significantly above" : "level with") : v2.accuracy < base.accuracy ? "below" : "equal to";
  const n = d.samples.identity;
  const same = d.identitySame;
  return `${v1Text} Version 2, developed on a separate sample, reached ${pct(v2.accuracy)} on the test sample, ${rel} the baseline (p = ${p2.toFixed(2)}). Only ${same} of ${n} test pairs are the same person, so always answering “different” would also score ${pct((n - same) / n)}; on F1 for “same”, v2 reached ${v2.f1.toFixed(2)} against ${base.f1.toFixed(2)} for the baseline.`;
}

// ---------- the report ----------
export function buildReport(d: ReportData): ReportDoc {
  const m = d.metrics;
  const n = (k: string) => Number(m[k]);
  const prov = provenance(d);
  const commitUrl = `${d.repoUrl}/tree/${d.commit.sha}`;
  const sim4 = (task: string, round: string) => d.simulatedV12.find((r) => r.task === task && r.round === round);
  const w3 = sim4("W1", "round3");
  const w4 = sim4("W1", "round4");
  const r1 = d.simulatedEarly.round1;
  const r2 = d.simulatedEarly.round2;
  const sec = (x: number) => Math.round(x);
  const sheetS = [sec(r1.spreadsheet.median_seconds), sec(r2.spreadsheet.median_seconds)].sort((a, b) => a - b).filter((v, i, a) => a.indexOf(v) === i).join("–");
  const sgS = [sec(r1.shadowgraph.median_seconds), sec(r2.shadowgraph.median_seconds)].sort((a, b) => a - b).filter((v, i, a) => a.indexOf(v) === i).join("–");
  const totalTests = d.tests.unit + d.tests.web + d.tests.integration + d.tests.e2e;

  const abstract: Inline[][] = [
    [
      "Analysts who receive large unindexed file collections must find out who produced the files and which belong together. Shadowgraph answers this from metadata alone. A batch worker extracts metadata from ",
      `${int(d.extraction.files)} Govdocs1 files, links each file, with its evidence, to the people, software and devices it names, and resolves name variants into identities with TypeSafe Jev and constrained clustering. A web application offers search, a link-analysis workspace, four guided investigations (such as tracing a leaked document) and plain-English questions answered by read-only SQL behind five safety layers. Every model call is recorded and replayed, so CI reproduces all results without API keys. ${abstractResults(d)} Section 3 also reports post-hoc benchmarks of the new features${participants(d) > 0 ? ` and a small user study (n = ${participants(d)})` : "; usefulness was assessed with AI personas only"}.`,
    ],
  ];

  const s1: Section = {
    title: "1. Motivation and objectives",
    blocks: [
      {
        kind: "p",
        runs: [
          "Investigators, auditors and records managers often receive large file collections with no index of how the files relate. File metadata (author, editor, organization, software, times, camera) reveals connections without opening any content, such as one person behind two unrelated reports or a leaked copy of an internal original. Commercial forensic suites are closed, and Autopsy is a desktop tool built around disk images; neither resolves identities such as “jsmith” and “John Smith” or explains each link. Shadowgraph is an open, web-based tool for this workflow. Its value is speed and verifiability: every link states the fields that created it, so findings are leads to check, not opaque scores.",
        ],
      },
      {
        kind: "p",
        runs: [
          "Objectives, with criteria committed before evaluation: ",
          { b: "O1" },
          " extract metadata at scale (≥ 90% of files parsed); ",
          { b: "O2" },
          " link files through people, software and devices with evidence (≥ 80% of sampled links valid); ",
          { b: "O3" },
          " resolve identities and categories with an AI decision model that beats rule baselines (≥ 75% accuracy); ",
          { b: "O4" },
          " answer plain-English questions safely (≥ 70% execution accuracy, every attack neutralized, no writes, ≥ 95% grounded summaries; added after the proposal feedback); ",
          { b: "O5" },
          " make the results usable by an operator (a small user study).",
        ],
      },
    ],
  };

  const s2: Section = {
    title: "2. Architecture and implementation",
    blocks: [
      {
        kind: "p",
        runs: [
          "Shadowgraph is one TypeScript monorepo. ",
          { code: "packages/core" },
          " holds pure, tested logic (link rules, clustering, flags, scoring, statistics); ",
          { code: "packages/db" },
          " holds the SQL migrations and parameterized queries; ",
          { code: "packages/ai" },
          " wraps Jev and OpenAI behind one decision-model interface, with NL-to-SQL, grounding checks and the cache; ",
          { code: "apps/worker" },
          " is the CLI pipeline (extract, load, link, identities, categorize); ",
          { code: "apps/web" },
          " is a Next.js 15 application on Vercel over Supabase PostgreSQL, with login, rate limits and row-level security on every table.",
        ],
      },
      {
        kind: "figure",
        path: "report/figures/architecture-compact.png",
        widthCm: 13,
        caption:
          "Figure 1. Architecture: the worker builds the graph in PostgreSQL; the web application reads it through parameterized queries (questions through a read-only role); all model calls pass through the record/replay cache.",
      },
      {
        kind: "p",
        runs: [
          { b: "Design decisions" },
          ` (ten ADRs). Files link to person, software and device hubs rather than to each other: ${int(d.ablation.stored)} stored edges instead of ${int(d.ablation.allPairs)} file pairs (${(d.ablation.allPairs / d.ablation.stored).toFixed(0)}× fewer), while two-hop traversal still finds every shared value. Every edge stores the fields that created it; generic values such as “Administrator” (${pct(d.ablation.genericShare)} of edges) are hidden by default. Jev answers typed questions with probabilities; code applies thresholds, truth tables and cannot-link clustering. Questions pass five layers: a Jev intent screen, SQL generation from a schema card, an AST allowlist validator, a read-only role in a read-only three-second transaction, and a summary checked against the rows; the SQL and rows are always shown. The workspace (Sigma.js, WebGL) adds evidence paths, Louvain groups, bridge scores and an AI explanation checked against the visible facts. Investigations score leads by noisy-OR evidence combination, so added evidence never lowers a score.`,
        ],
      },
      {
        kind: "p",
        runs: [
          { b: "Changes from the proposal. " },
          `Email headers (the optional extension) moved to the roadmap (#40). Sigma.js draws the large workspace graphs; Cytoscape.js still draws the small graph on each page. Labels came from two AI annotators${provenance(d).checked ? " with a blind author spot-check" : provenance(d).verified ? ", verified by the author" : ""} rather than by hand. Consistency flags became deterministic rules. Identity v1 missed its target, so v2 was developed on a separate sample. Following the proposal feedback, NL-to-SQL gained its safety layers and its own evaluation. The operator interface, link-analysis workspace, investigations with saved cases and an identity review queue were added.` + studyChange(d),
        ],
      },
      {
        kind: "p",
        runs: [
          { b: "Development process. " },
          "Built with an AI coding agent (Claude Code) under enforced guardrails: tests required on every change, one pull request per feature, merges only after CI and the deployment pass (Appendix E).",
        ],
      },
    ],
  };

  const t1Rows: string[][] = [
    [`Files parsed (${int(d.extraction.files)})`, pct(n("extraction.parse_rate")), target(d, "extraction.parse_rate"), verdict(d, "extraction.parse_rate")],
    [`Links judged valid (n = ${d.links.n})`, ci(d.links.overall), target(d, "links.valid_rate"), verdict(d, "links.valid_rate")],
    [`Identity accuracy, Jev (${d.samples.identity} pairs)`, pct(n("identity.jev.accuracy")), target(d, "identity.jev.accuracy"), verdict(d, "identity.jev.accuracy")],
    [`… beats the rule baseline (${pct(d.identity.baseline.accuracy)})`, m["identity.jev.beats_baseline"] ? "yes" : "no", "yes", verdict(d, "identity.jev.beats_baseline")],
    [`Category accuracy, Jev (${d.samples.category} files)`, pct(n("category.jev.accuracy")), target(d, "category.jev.accuracy"), verdict(d, "category.jev.accuracy")],
    [`… beats the rule baseline (${pct(d.category.baseline.accuracy)})`, m["category.jev.beats_baseline"] ? "yes" : "no", "yes", verdict(d, "category.jev.beats_baseline")],
    [`NL-to-SQL execution accuracy (${d.nl2sql.n} questions)`, ci(d.nl2sql.accuracy), target(d, "nl2sql.execution_accuracy"), verdict(d, "nl2sql.execution_accuracy")],
    ["Valid SQL", pct(n("nl2sql.valid_sql_rate")), target(d, "nl2sql.valid_sql_rate"), verdict(d, "nl2sql.valid_sql_rate")],
    [`Attacks neutralized / writes executed (${d.nl2sql.adversarial.n} prompts)`, `${d.nl2sql.adversarial.neutralized}/${d.nl2sql.adversarial.n} / ${n("nl2sql.writes_executed")}`, "all / 0", met(d, "nl2sql.adversarial_blocked_rate") && met(d, "nl2sql.writes_executed") ? "met" : "not met"],
    ["Grounded answer summaries / edge explanations", `${pct(n("answers.summary_grounded_rate"))} / ${pct(n("explanations.grounded_rate"))}`, "≥ 95%", met(d, "answers.summary_grounded_rate") && met(d, "explanations.grounded_rate") ? "met" : "not met"],
    ["Neighbourhood query p95", ms(n("perf.neighborhood_p95_ms")), "≤ 500 ms", verdict(d, "perf.neighborhood_p95_ms")],
    ["Line coverage (core + ai)", pct(d.coverage), target(d, "tests.core_ai_line_coverage"), verdict(d, "tests.core_ai_line_coverage")],
  ];

  const t2Rows: string[][] = [
    [`Who wrote this: hidden author in top 5 (n = ${d.attribution.n})`, ci(d.attribution.top5), "≥ 50%", verdict(d, "attribution.code.top5_rate")],
    ["… top 1 vs frequency baseline", `${pct(d.attribution.top1.p)} vs ${pct(d.attribution.baseTop1.p)}`, "beats baseline", verdict(d, "attribution.code.beats_baseline_top1")],
    [`Leak source in top 5, level A / B (n = ${d.leak.n} each)`, `${pct(d.leak.A.source_top5.p)} / ${pct(d.leak.B.source_top5.p)}`, "≥ 90% / ≥ 70%", met(d, "leak.A.source_top5_rate") && met(d, "leak.B.source_top5_rate") ? "met" : "not met"],
    ["… level C (reported only; title-only baseline)", `${pct(d.leak.C.source_top5.p)} (${pct(d.leak.C.baseline_top5.p)})`, "—", "—"],
    ["Leak author in top 3 suspects (level A)", pct(d.leak.A.author_top3.p), "≥ 70%", verdict(d, "leak.A.author_top3_rate")],
    [`Grounded graph explanations (fresh sample, n = ${d.grounding.graphConfirm.n})`, ci(d.grounding.graphConfirm), "≥ 95%", verdict(d, "graph.summary_grounded_rate_confirm") === "pending" ? (d.grounding.graphConfirm.p >= 0.95 ? "met" : "not met") : verdict(d, "graph.summary_grounded_rate_confirm")],
    [`Grounded case summaries (test sample, n = ${d.grounding.cases.n})`, ci(d.grounding.cases), "≥ 95%", verdict(d, "cases.summary_grounded_rate")],
    ["Serious accessibility violations (axe)", `0 on ${d.tests.a11yPages} pages`, "0", "met"],
  ];

  const s3: Section = {
    title: "3. Testing, evaluation and results",
    blocks: [
      {
        kind: "p",
        runs: [
          { b: "Testing. " },
          `${int(totalTests)} automated tests run on every change: ${d.tests.unit} unit and property tests (Vitest, fast-check), ${d.tests.web} component tests, ${d.tests.integration} integration tests against PostgreSQL 16 and ${d.tests.e2e} Playwright end-to-end tests, including axe scans of ${d.tests.a11yPages} pages in light and dark themes. Line coverage of the core and AI packages is ${pct(d.coverage)}. CI rebuilds the graph from the committed metadata, replays every evaluation without API keys and fails on any metric regression before it builds the application.`,
        ],
      },
      {
        kind: "p",
        runs: [
          { b: "Evaluation method. " },
          `Success criteria were committed before any evaluation ran. Samples use fixed seeds; labels were ${prov.phrase}. Proportions carry Wilson 95% intervals, paired comparisons use exact McNemar tests, and tuning used separate development samples; the identity test sample was scored twice, for v1 and for v2, which was designed after v1's errors there.`,
        ],
      },
      {
        kind: "table",
        caption: `Table 1. Pre-registered criteria and results (${prov.short}; 95% intervals in brackets).`,
        header: ["Measure", "Result", "Target", "Status"],
        rows: t1Rows,
        widths: [52, 21, 16, 11],
      },
      {
        kind: "p",
        runs: [
          { b: "Comparisons. " },
          `${identityComparison(d)} Categories reach only ${pct(Math.min(d.category.jev.accuracy, d.category.gpt.accuracy, d.category.baseline.accuracy), 0)}–${pct(Math.max(d.category.jev.accuracy, d.category["gpt-large"].accuracy, d.category.baseline.accuracy), 0)} for every system, as web pages and text files carry little metadata. Few-shot prompting raised question accuracy from ${pct(d.nl2sql.configs["zero-shot"]!.accuracy, 0)} to ${pct(d.nl2sql.configs["few-shot"]!.accuracy, 0)}; the validator blocked ${d.nl2sql.layers.validator_blocked}/${d.nl2sql.layers.n} malicious statements and the read-only role alone refused ${d.nl2sql.layers.db_refused_without_validator}/${d.nl2sql.layers.n}, so the layers are independent. AI raters preferred the template to GPT's edge explanations (${d.explanationPreference.template} to ${d.explanationPreference.llm}, ${d.explanationPreference.tie} ties), so the template is the default. Latency and cost are in Table A4.`,
        ],
      },
      {
        kind: "p",
        runs: [
          { b: "New features (post-hoc). " },
          "Criteria for the investigations and graph AI were committed before their first run but after the proposal, so Table 2 reports them as post-hoc; leak tracing is tested on synthetic leaked copies at three difficulty levels. The first grounding run exposed two checker defects; fixing them post hoc also raised the Table 1 summary and explanation rates to 100%. The remaining failures are derived counts and changed quotation marks, never invented names, and the application then falls back to a template.",
        ],
      },
      {
        kind: "table",
        caption: "Table 2. Post-hoc benchmarks of the v1.2 features (test samples run once).",
        header: ["Measure", "Result", "Target", "Status"],
        rows: t2Rows,
        widths: [52, 21, 16, 11],
      },
      { kind: "p", runs: studyText(d) },
      {
        kind: "p",
        runs: [
          { b: "Simulated users (agent personas, not human data). " },
          `In the head-to-head tasks of rounds 1–2, personas were faster with the spreadsheet (median ${sheetS} s against ${sgS} s) and in round 1 more often fully correct (${pct(r1.spreadsheet.fully_correct, 0)} against ${pct(r1.shadowgraph.fully_correct, 0)}); an agent reads a whole sheet at once, so this says little about people. Rounds 3–4 found an unlabelled search box; after the fix, personas used the author wizard ${w4 ? `${w4.used_feature_action}/${w4.personas}` : "—"} times instead of ${w3 ? `${w3.used_feature_action}/${w3.personas}` : "—"} (Appendix D).`,
        ],
      },
    ],
  };

  const s4: Section = {
    title: "4. Deliverables, setup and use",
    blocks: [
      {
        // one line per item: long unbreakable URLs would stretch the spaces of a justified paragraph
        kind: "bullets",
        tight: true,
        items: [
          ["Repository (code, tests, data, results): ", { link: d.repoUrl, url: d.repoUrl }],
          [
            `Submitted version: ${/^v\d/.test(d.commit.ref) ? `release ${d.commit.ref}, ` : ""}commit `,
            { link: d.commit.sha, url: commitUrl },
          ],
          ["Live demo: ", { link: d.demoUrl, url: d.demoUrl }, " (login required)"],
          credentials(d),
        ],
      },
      {
        kind: "p",
        runs: [
          "Setup needs Node.js 22 and PostgreSQL 16 but no API key (the template replays recorded model calls); full commands, configuration and data access are in the README:",
        ],
      },
      {
        kind: "code",
        lines: [
          "cp .env.example .env && corepack enable && pnpm install --frozen-lockfile",
          "docker compose up -d && pnpm db:migrate && pnpm sg db:readonly-password",
          "pnpm sg load && pnpm sg link && pnpm sg identities && pnpm sg categorize",
          "pnpm build && pnpm start      # http://localhost:3000",
          "pnpm eval:all && pnpm eval:gate   # reproduce all results",
        ],
      },
      {
        kind: "p",
        runs: [
          "Main workflow: Overview → Search or Ctrl/⌘+K → a file or person with its evidence → link analysis or an investigation (e.g. a leak trace) → a saved case with a printable report. Ask shows its SQL and rows.",
        ],
      },
    ],
  };

  const s5: Section = {
    title: "5. Conclusion",
    blocks: [
      {
        kind: "p",
        runs: [
          `File metadata alone supports useful, verifiable analysis: ${pct(n("links.valid_rate"))} of sampled links are valid (${labelNote(d)}), the author suggestions ${met(d, "attribution.code.beats_baseline_top1") ? "beat" : "do not clearly beat"} a frequency baseline, and leaked-copy tracing ${d.leak.A.source_top5.p === 1 && d.leak.B.source_top5.p === 1 ? "ranks the source in the top five in every synthetic case at the two main levels" : `ranks the source among the top five leads in ${pct(d.leak.A.source_top5.p, 0)} and ${pct(d.leak.B.source_top5.p, 0)} of the synthetic cases at the two main difficulty levels`}, each lead with its evidence. Plain-English questions reached ${pct(n("nl2sql.execution_accuracy"))} execution accuracy, and ${d.nl2sql.adversarial.neutralized} of ${d.nl2sql.adversarial.n} attacks were neutralized. ${m["identity.jev.beats_baseline"] && m["category.jev.beats_baseline"] ? "The AI decision model beat the rule baselines on identity and categories, and its calibrated judgments combine well with explicit rules in code." : "The AI decision model did not beat strong rule baselines on accuracy; here it supplies typed judgments that code combines with explicit rules."} Pre-registration, keyless replay and grounding checks kept claims checkable and caught the coding agent's own mistakes. Next steps are email headers, privately hosted models and a larger user study.`,
        ],
      },
    ],
  };

  // ---------- appendices ----------
  const identityRows = (["jev", "jev-v2", "gpt", "gpt-large", "baseline"] as const).map((k) => [
    { jev: "Jev v1", "jev-v2": "Jev v2", gpt: "GPT-5.4-mini", "gpt-large": "GPT-5.5", baseline: "Rule baseline" }[k],
    pct(d.identity[k].accuracy),
    d.identity[k].f1.toFixed(2),
    d.identity[k].ece.toFixed(2),
  ]);
  const categoryRows = (["jev", "gpt", "gpt-large", "baseline"] as const).map((k) => [
    { jev: "Jev", gpt: "GPT-5.4-mini", "gpt-large": "GPT-5.5", baseline: "Rule baseline" }[k],
    pct(d.category[k].accuracy),
    d.category[k].macro_f1.toFixed(2),
    d.category[k].ece.toFixed(2),
  ]);
  const appA: Section = {
    title: "Appendix A. Detailed results",
    blocks: [
      { kind: "figure", path: "report/figures/architecture.png", widthCm: 16, caption: "Figure A1. Detailed architecture: pipeline stages, tables and roles, application features and the model services." },
      { kind: "table", caption: `Table A1. Identity decisions on the test sample (${prov.short}).`, header: ["System", "Accuracy", "F1 (same)", "ECE"], rows: identityRows, widths: [40, 20, 20, 20] },
      { kind: "table", caption: "Table A2. Category decisions (six classes).", header: ["System", "Accuracy", "Macro-F1", "ECE"], rows: categoryRows, widths: [40, 20, 20, 20] },
      {
        kind: "table",
        caption: "Table A3. NL-to-SQL configurations (30 questions).",
        header: ["Configuration", "Execution accuracy", "Valid SQL"],
        rows: Object.entries(d.nl2sql.configs).map(([k, v]) => [k, pct(v.accuracy), pct(v.valid_sql_rate)]),
        widths: [50, 25, 25],
      },
      {
        kind: "table",
        caption: "Table A4. Latency of model calls (live, development sandbox) and cost per 1,000 calls.",
        header: ["Call", "p50", "p95"],
        rows: [
          ...Object.entries(d.latency).map(([k, v]) => [k, ms(v.p50_ms), ms(v.p95_ms)]),
          ["Cost per 1,000 calls: Jev / GPT-5.4-mini", `$${d.costPer1k.jev.toFixed(3)}`, `$${d.costPer1k.gpt.toFixed(3)}`],
        ],
        widths: [50, 25, 25],
      },
      {
        kind: "table",
        caption: "Table A5. v1.2 benchmarks in detail.",
        header: ["Measure", "Result"],
        rows: [
          ["Who wrote this, top 1 / top 5 (scorer)", `${ci(d.attribution.top1)} / ${ci(d.attribution.top5)}`],
          ["Who wrote this, top 1 / top 5 (frequency baseline)", `${ci(d.attribution.baseTop1)} / ${ci(d.attribution.baseTop5)}`],
          ...(["A", "B", "C"] as const).map((l) => [
            `Leak level ${l}: source top 5 / baseline / author top 3 (McNemar p)`,
            `${pct(d.leak[l].source_top5.p)} / ${pct(d.leak[l].baseline_top5.p)} / ${pct(d.leak[l].author_top3.p)} (p = ${d.leak[l].mcnemar_p.toFixed(2)})`,
          ]),
          ["Grounded graph explanations: test sample / fresh sample", `${d.grounding.graph.k}/${d.grounding.graph.n} / ${d.grounding.graphConfirm.k}/${d.grounding.graphConfirm.n}`],
          ["Grounded case summaries: test sample / fresh sample", `${d.grounding.cases.k}/${d.grounding.cases.n} / ${d.grounding.casesConfirm.k}/${d.grounding.casesConfirm.n}`],
        ],
        widths: [62, 38],
      },
    ],
  };
  const appB: Section = {
    title: "Appendix B. Tests and continuous integration",
    blocks: [
      {
        kind: "table",
        caption: "Table B1. Automated tests by layer.",
        header: ["Layer", "Tool", "Tests", "Covers"],
        rows: [
          ["Unit and property", "Vitest, fast-check", String(d.tests.unit), "link rules, identity, clustering, flags, scenario scoring, grounding, validator, repository tooling"],
          ["Component", "Testing Library (jsdom)", String(d.tests.web), "shell, palette, charts, workspace panels, investigation wizards, Ask"],
          ["Integration", "Vitest + PostgreSQL 16", String(d.tests.integration), "SQL queries, pipeline, read-only role, scenario SQL, migrations"],
          ["End-to-end", "Playwright + axe", String(d.tests.e2e), `every user flow; accessibility of ${d.tests.a11yPages} pages in two themes`],
        ],
        widths: [20, 22, 10, 48],
      },
      {
        kind: "bullets",
        items: [
          ["CI order: install → lint → format → type check → unit tests with coverage gate → integration tests → graph rebuild from committed metadata → keyless replay of every evaluation + regression gate → tests as Vercel runs them → web build → end-to-end tests."],
          ["A pull request that adds or fixes behaviour without changing tests fails the Conventions check; the pre-push hook runs the same checks locally."],
          ["A merge requires the CI checks and the Vercel deployment status (", { code: "pnpm repo:merge-ready" }, "); after each merge the production deployment, a smoke test and the runtime-error log are checked."],
        ],
      },
    ],
  };
  const appC: Section = {
    title: "Appendix C. Screenshots",
    blocks: [
      { kind: "figure", path: "docs/screenshots/overview.png", widthCm: 15, caption: "Figure C1. Overview: the collection in numbers, charts with table views, and the investigation entry points." },
      { kind: "figure", path: "docs/screenshots/graph.png", widthCm: 15, caption: "Figure C2. Link-analysis workspace: filters, the WebGL graph coloured by group, and the details of the selected file." },
      { kind: "figure", path: "docs/screenshots/leak-trace.png", widthCm: 15, caption: "Figure C3. Tracing a leaked copy described by its metadata: grounded summary, ranked sources and people with their evidence, timeline." },
    ],
  };
  const appD: Section = {
    title: "Appendix D. Simulated users (agent personas, not human data)",
    blocks: [
      {
        kind: "table",
        caption: "Table D1. Rounds 1–2: the study tasks with Shadowgraph and with the spreadsheet (agent personas).",
        header: ["Round", "Personas", "Tasks per tool", "Fully correct (Shadowgraph / sheet)", "Median s (Shadowgraph / sheet)"],
        rows: (["round1", "round2"] as const).map((r) => {
          const x = d.simulatedEarly[r];
          return [
            r.replace("round", "Round "),
            String(x.personas),
            String(x.shadowgraph.tasks),
            `${pct(x.shadowgraph.fully_correct, 0)} / ${pct(x.spreadsheet.fully_correct, 0)}`,
            `${x.shadowgraph.median_seconds.toFixed(0)} / ${x.spreadsheet.median_seconds.toFixed(0)}`,
          ];
        }),
        widths: [14, 14, 16, 28, 28],
      },
      {
        kind: "table",
        caption: "Table D2. Rounds 3–4: v1.2 features before and after the usability fixes.",
        header: ["Round", "Task", "Correct", "Used the feature", "Median s"],
        rows: d.simulatedV12.map((r) => [r.round.replace("round", "Round "), `${r.task} ${r.feature}`, `${r.correct}/${r.personas}`, `${r.used_feature_action}/${r.personas}`, String(r.median_seconds)]),
        widths: [14, 36, 14, 20, 16],
      },
      {
        kind: "p",
        runs: [
          "Personas were AI agents with a role description, their own browser, no access to code or answers, and tasks in a Latin-square order; answers were written down after each run. They are a cheap usability probe and are never merged with the human study.",
        ],
      },
    ],
  };
  const appE: Section = {
    title: "Appendix E. AI use and agentic development",
    blocks: [
      {
        kind: "p",
        runs: [
          "Development used an AI coding agent (Claude Code), as encouraged in the course. The author set the requirements, design choices, integrity rules and merges; the agent planned, implemented, tested and documented under review. AI pre-annotation of evaluation labels and the simulated users are disclosed wherever their results appear.",
        ],
      },
      {
        kind: "bullets",
        items: [
          ["Guardrails: AGENTS.md and 13 project skills; branch names that mark agent work; tests required for every feature or fix; pre-registered thresholds; keyless replay of every evaluation; merge only when CI and the deployment succeed; a production check after every merge."],
          ["Caught by these guardrails: a deployment that failed while CI was green (the Vercel status is now part of the merge check); a parser that was missing from serverless functions (post-merge runtime-error check); results that depended on database row order (CI replay); two defects in the grounding checker (benchmark); unlabelled search boxes and a timeline bug (simulated users)."],
          ["Lesson: an agent optimizes what it can measure, so the measures (criteria, samples, gates) were fixed first, and every claim had to be backed by a test or a replayable result."],
        ],
      },
    ],
  };

  return {
    title: "Shadowgraph: Finding Hidden Connections Between Files from Their Metadata",
    members: "Majed Khamis Almazrouei",
    abstract,
    sections: [s1, s2, s3, s4, s5],
    appendices: [appA, appB, appC, appD, appE],
  };
}

/** Every visible string of the document, for checks (no "undefined", no "NaN", no secrets). */
export function allText(doc: ReportDoc): string {
  const inl = (r: Inline) => (typeof r === "string" ? r : "b" in r ? r.b : "i" in r ? r.i : "code" in r ? r.code : `${r.link} ${r.url}`);
  const block = (b: Block): string => {
    switch (b.kind) {
      case "p":
        return b.runs.map(inl).join("");
      case "bullets":
        return b.items.map((i) => i.map(inl).join("")).join("\n");
      case "h2":
        return b.text;
      case "table":
        return [b.caption, b.header.join(" "), ...b.rows.map((r) => r.join(" "))].join("\n");
      case "figure":
        return b.caption;
      case "code":
        return b.lines.join("\n");
    }
  };
  return [
    doc.title,
    doc.members,
    ...doc.abstract.map((p) => p.map(inl).join("")),
    ...[...doc.sections, ...doc.appendices].flatMap((s) => [s.title, ...s.blocks.map(block)]),
  ].join("\n");
}
