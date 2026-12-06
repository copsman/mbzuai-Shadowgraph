/**
 * Content of the final report (MBZUAI brief: title + team, Abstract, sections 1–5, ≤ 4 pages, appendices).
 * Pure: every number comes from `ReportData`, which `report/build-report.ts` loads from `eval/results/*.json` and
 * `report/data/inventory.json`. Nothing is typed by hand, so the report always matches the committed results, and
 * the wording follows the provenance of each number: provisional AI-consensus labels vs author-verified labels, the
 * real user study vs "pending", simulated users always labelled simulated.
 */

import type { Access } from "./access";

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
  /** answers that were "I don't know" (participant gave up) */
  gave_up?: number;
}
export interface ReportData {
  metrics: Record<string, number | boolean>;
  thresholds: Record<string, { min?: number; max?: number; equals?: unknown; source: string; post_hoc?: boolean }>;
  /** confirm: the fresh identity sample (post-hoc), when it exists */
  labels: { links: LabelSource; names: LabelSource; files: LabelSource; explanations: LabelSource; confirm?: LabelSource };
  kappa: { names: number; files: number; links: number };
  /** author_correction_rate per kind, once the author verified the labels (import_verified.py) */
  verification: Record<
    string,
    { n: number; author_correction_rate: number; agreed?: number; author_changed_agreed_label?: number; disagreements_resolved?: number }
  > | null;
  /** the author's check of the NL-to-SQL gold queries (eval/results/nl2sql_gold_verification.json), once imported */
  nl2sqlGold?: { n: number; confirmed: number; corrected: string[] } | null;
  /** the author's blind spot-check of the AI consensus (eval/results/author_check.json), once imported */
  authorCheck: { n: number; agrees: number; p: number; lo: number; hi: number; decided: number; disagreements: number } | null;
  links: {
    n: number;
    /** unweighted, as pre-registered */
    overall: Ci;
    /** post-hoc: per-rule rates weighted by each rule's share of the non-generic edges */
    weighted: Ci;
    byRule: { rule: string; n: number; valid: number; population: number }[];
    populationTotal: number;
  };
  identity: Record<"jev" | "jev-v2" | "gpt" | "gpt-large" | "baseline", { accuracy: number; f1: number; ece: number }>;
  identityMcnemar: { jev_vs_baseline: number; jev_v2_vs_baseline: number };
  samples: { identity: number; category: number };
  /** 95% intervals of the Table 1 accuracies */
  accuracyCi: { identity: Ci; identityV2: Ci; category: Ci };
  /** identity test pairs that are the same person (the rest are different people) */
  identitySame: number;
  /** Post-hoc: identity v2, v1 and the rule baseline once on a fresh sample (null until it has run). */
  identityConfirm: {
    n: number;
    same: number;
    v2: { accuracy: number; lo: number; hi: number; f1: number };
    v1: { accuracy: number; f1: number };
    baseline: { accuracy: number; f1: number };
    p: number;
  } | null;
  /** AI raters' preference between GPT edge explanations and the template */
  explanationPreference: { llm: number; template: number; tie: number };
  category: Record<"jev" | "gpt" | "gpt-large" | "baseline", { accuracy: number; macro_f1: number; ece: number }>;
  nl2sql: {
    n: number;
    accuracy: Ci;
    configs: Record<string, { accuracy: number; valid_sql_rate: number }>;
    adversarial: { n: number; neutralized: number };
    layers: { n: number; validator_blocked: number; db_refused_without_validator: number };
    /** test questions that closely match a few-shot example in the prompt (post-hoc finding) */
    overlapping: number;
    /** the main configuration and zero-shot on the other questions */
    clean: Ci & { k: number; n: number };
    cleanZeroShot: Ci & { k: number; n: number };
    /** every configuration on the questions without overlap */
    cleanByConfig: Record<string, number>;
    /** the main configuration with examples that overlap no test question, on all questions (post-hoc) */
    heldout: (Ci & { config: string; k: number; n: number; pVsZeroShot: number; pVsMain: number }) | null;
  };
  perf: { medianNodes: number; largestHubsP95: number | null; largestHubsNodes: number | null };
  latency: Record<string, { p50_ms: number; p95_ms: number }>;
  costPer1k: { jev: number; gpt: number };
  ablation: { stored: number; fileFile: number; allPairs: number; genericShare: number };
  extraction: { files: number; parsed: number };
  attribution: { top1: Ci; top5: Ci; baseTop1: Ci; baseTop5: Ci; n: number };
  leak: Record<"A" | "B" | "C", { source_top5: Ci; baseline_top5: Ci; author_top3: Ci; mcnemar_p: number }> & { n: number };
  grounding: { graph: Ci & { k: number; n: number }; cases: Ci & { k: number; n: number }; graphConfirm: Ci & { k: number; n: number }; casesConfirm: Ci & { k: number; n: number } };
  study: {
    participants: number;
    shadowgraph: StudyCondition;
    spreadsheet: StudyCondition;
    /** how the logged sessions ran (eval-study.ts, sessionTiming), when computed */
    timing?: {
      session_minutes: { min: number; max: number } | null;
      give_up_seconds: Record<string, { n: number; median: number | null }>;
    };
    debrief_notes?: boolean;
  } | null;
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
  /** only in the submission build: credentials for full access from a local computer (Appendix G) */
  access?: Access | null;
}

// ---------- formatting helpers ----------
export const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
export const ci = (c: Ci, d = 0) => `${pct(c.p, 1)} [${pct(c.lo, d)}, ${pct(c.hi, d)}]`;
const int = (n: number) => n.toLocaleString("en-US");
const ms = (n: number) => `${int(Math.round(n))} ms`;
export const shortSha = (sha: string) => sha.slice(0, 7);

/**
 * What the few-shot overlap means for accuracy (post-hoc): the held-out examples on all questions when they have run,
 * otherwise the main configuration on the questions without overlap.
 */
export function heldoutText(d: ReportData): string {
  const h = d.nl2sql.heldout;
  const zero = d.nl2sql.configs["zero-shot"]!.accuracy;
  if (!h)
    return `On the other ${d.nl2sql.clean.n}, accuracy is ${ci(d.nl2sql.clean)} with examples and ${pct(d.nl2sql.cleanZeroShot.p)} without, so most of the gain came from the overlap; the target is still met (Table A4).`;
  const k0 = Math.round(zero * d.nl2sql.n);
  const kMain = Math.round(d.nl2sql.accuracy.p * d.nl2sql.n);
  const versus = h.k === k0 ? "the same as without examples" : `against ${pct(zero)} without examples (McNemar p = ${h.pVsZeroShot.toFixed(2)})`;
  const gain = h.k <= k0 ? ", so the gain came from the overlap" : h.k < kMain ? ", so part of the gain came from the overlap" : "";
  const goal = met(d, "nl2sql.heldout.execution_accuracy") ? "still met" : "missed";
  return `With eight new examples that overlap none, accuracy is ${ci(h)}, ${versus}${gain}; the ${target(d, "nl2sql.heldout.execution_accuracy")} target is ${goal} (post-hoc, Table A4).`;
}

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
  const main = [d.labels.links, d.labels.names, d.labels.files];
  // the accuracy numbers rest on the link, name-pair and category labels; explanation ratings are named separately
  const verified = main.every((s) => s === "author-verified");
  const checked = !verified && main.some((s) => s === "ai-consensus-author-checked") && d.authorCheck !== null;
  const k = `κ = ${d.kappa.names.toFixed(2)} for name pairs, ${d.kappa.files.toFixed(2)} for categories and ${d.kappa.links.toFixed(2)} for links`;
  if (verified) {
    const v = Object.entries(d.verification ?? {});
    const rates = v.map(([kind, x]) => `${kind.replace("_", " ")} ${pct(x.author_correction_rate)}`).join(", ");
    const counted = v.length > 0 && v.every(([, x]) => x.agreed !== undefined && x.author_changed_agreed_label !== undefined);
    const sum = (f: (x: (typeof v)[number][1]) => number) => v.reduce((s, [, x]) => s + f(x), 0);
    const changes = !v.length
      ? ""
      : counted
        ? `, who changed ${sum((x) => x.author_changed_agreed_label!)} of ${sum((x) => x.agreed!)} agreed labels and decided all ${sum((x) => x.disagreements_resolved ?? 0)} disagreements`
        : `, who changed ${rates} of the labels the annotators agreed on`;
    const c = d.authorCheck;
    const blind = c
      ? `; a blind check of ${c.n} random agreed items, labelled first, matched the AI consensus on ${c.agrees} (${pct(c.p, 0)} [${pct(c.lo, 0)}, ${pct(c.hi, 0)}])`
      : "";
    const g = d.nl2sqlGold;
    const gold = g
      ? `; the author confirmed ${g.confirmed} of ${g.n} NL-to-SQL gold queries${g.corrected.length ? ` and corrected ${g.corrected.length === 1 ? "one" : g.corrected.length}` : ""}`
      : "";
    const rest = [
      d.labels.explanations !== "author-verified" ? "the explanation ratings" : null,
      d.labels.confirm && d.labels.confirm !== "author-verified" && d.identityConfirm ? "the fresh identity sample" : null,
    ].filter(Boolean);
    return {
      verified,
      checked: false,
      phrase: `pre-annotated by two independent AI annotators (${k}) and verified item by item by the author${changes}${blind}${gold}${rest.length ? `; ${rest.join(" and ")} remain AI consensus` : ""}`,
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

/** The session length docs/user-study-protocol.md plans (training, both tool blocks, SUS forms, debrief). */
export const PROTOCOL_MINUTES = 25;
/** The logged sessions' range in minutes when every one was shorter than the protocol plans, else null. */
export function shortSessions(d: ReportData): { min: number; max: number } | null {
  const m = d.study?.timing?.session_minutes;
  return m && m.max < PROTOCOL_MINUTES ? m : null;
}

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
      "No real participants could be recruited before the deadline, so AI personas replaced the planned study (3–5 people, Shadowgraph against a spreadsheet of the same metadata); this is weaker evidence.",
    ];
  const sg = d.study!.shadowgraph;
  const sp = d.study!.spreadsheet;
  const quick = d.study!.timing?.give_up_seconds.spreadsheet?.median ?? null;
  const short = shortSessions(d);
  return [
    {
      b: `User study (n = ${n} real participant${n === 1 ? "" : "s"}, ${n < 3 ? "indicative only; the proposal planned 3–5" : "descriptive only"}). `,
    },
    `Each did three tasks per tool (counterbalanced). With Shadowgraph, ${pct(sg.fully_correct, 0)} vs ${pct(sp.fully_correct, 0)} of answers were fully correct (mean F1 ${sg.mean_f1.toFixed(2)} vs ${sp.mean_f1.toFixed(2)}) and SUS ${sg.mean_sus.toFixed(1)} vs ${sp.mean_sus.toFixed(1)}; the median task time was ${int(Math.round(sg.median_seconds))} s vs ${int(Math.round(sp.median_seconds))} s${sp.gave_up !== undefined && sg.gave_up !== undefined && sp.gave_up + sg.gave_up > 0 ? `, and spreadsheet users gave up on ${sp.gave_up} of ${sp.tasks} tasks${quick ? ` after a median of ${Math.round(quick)} s` : ""} (${sg.gave_up} with Shadowgraph)` : ""}.${short ? ` Sessions were shorter than the protocol (${Math.round(short.min)}–${Math.round(short.max)} min, not ${PROTOCOL_MINUTES}${d.study!.debrief_notes === false ? "; no debrief notes" : ""}), so the comparison likely favours Shadowgraph.` : ""}${n < 3 ? " With so few participants these are descriptive results, not significance tests." : ""}`,
  ];
}

/** The sentence for "Changes from the proposal" about the user study (empty when it ran as planned). */
export function studyChange(d: ReportData): string {
  const n = participants(d);
  if (n === 0) return " Usefulness was assessed with AI personas only, as no real participants were available.";
  if (n < 3) return ` The user study had ${n} participant${n === 1 ? "" : "s"} instead of 3–5; AI personas complement it.`;
  return "";
}

/**
 * The grader login and the pointer to the credentials appendix. The values appear only in the submission build
 * (`--submission`); the committed report never holds them.
 */
export function credentials(d: ReportData): Inline[][] {
  if (!d.grader) return [["Grader login and full-access credentials: in the submitted PDF only (Appendix G)"]];
  return [
    ["Grader login: user ", { code: d.grader.user }, ", password ", { code: d.grader.password }],
    ...(d.access ? [[`Full access from your own computer: Appendix G (valid until ${d.access.validUntil})`]] : []),
  ];
}

/** Appendix G, in the submission build only: what the credentials give, how to use them, and when they expire. */
/** The dedicated pooler is IPv6-only: say so, and give the shared pooler's lines (IPv4) when they were configured. */
function ipv4Note(a: NonNullable<ReportData["access"]>): Block[] {
  if (!a.dedicated) return [];
  const lead = "The database host above is the project's dedicated pooler, which Supabase serves over IPv6 only.";
  if (!a.ipv4Env.length) return [{ kind: "p", runs: [`${lead} The computer therefore needs an IPv6 connection.`] }];
  return [
    { kind: "p", runs: [`${lead} On a network without IPv6, use these two lines instead (the shared pooler, over IPv4):`] },
    { kind: "code", lines: a.ipv4Env.map((e) => `${e.name}=${e.value}`) },
  ];
}

export function accessAppendix(d: ReportData): Section | null {
  const a = d.access;
  if (!a || !d.grader) return null;
  return {
    title: "Appendix G. Credentials for full access (submitted copy only)",
    blocks: [
      {
        kind: "p",
        runs: [
          `These credentials are included so that the examiner can get full access to the project from their own computer: a local checkout can read the hosted database and call the live AI models, and the hosted app can be used with both of its accounts. They are valid for one month, until ${a.validUntil}; after that the API keys are revoked and the passwords changed. They appear only in this submitted copy, never in the repository.`,
        ],
      },
      {
        kind: "bullets",
        tight: true,
        items: [
          ["Hosted app: ", { link: d.demoUrl, url: d.demoUrl }],
          ["Grader account: user ", { code: d.grader.user }, ", password ", { code: d.grader.password }],
          ["Study account (the /study page): user ", { code: a.study.user }, ", password ", { code: a.study.password }],
        ],
      },
      {
        kind: "p",
        runs: [
          "To use the hosted database and live models locally, follow the README's installation, then set these lines in ",
          { code: ".env" },
          " (each value is one line: rejoin any value the page wraps) and run ",
          { code: "pnpm build && pnpm start" },
          ":",
        ],
      },
      { kind: "code", lines: a.env.map((e) => `${e.name}=${e.value}`) },
      ...ipv4Note(a),
      {
        kind: "p",
        runs: [
          "The local app at http://localhost:3000 then reads the hosted graph, and Ask and the AI summaries call the live models. ",
          { code: "sg_app" },
          " is the web app's own database role: it reads every table, but writes only its logs, saved cases, identity feedback, study answers and cached link explanations, and cannot change the schema. ",
          { code: "sg_readonly" },
          " runs the generated SQL. The pipeline (",
          { code: "pnpm sg …" },
          ") rebuilds tables as the owner, so it runs only against a local database, as in the README. With the keys set, ",
          { code: "AI_CACHE_MODE=auto" },
          " lets the evaluations call the models for anything not recorded.",
        ],
      },
    ],
  };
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
    `question answering (${pct(Number(m["nl2sql.execution_accuracy"]))} execution accuracy${d.nl2sql.heldout ? `, ${pct(d.nl2sql.heldout.p)} with held-out prompt examples` : ""}, ${d.nl2sql.adversarial.neutralized} of ${d.nl2sql.adversarial.n} attacks neutralized)`,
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
    ...(notBeating.length ? [`${list(notBeating)} decisions did not beat the rule baselines`] : []),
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
      : `Identity v1 (${pct(v1.accuracy)}) met its accuracy target but not the rule baseline (${pct(base.accuracy)}; McNemar p = ${p1.toFixed(3)}); it merged names with conflicting initials.`;
  const rel = v2.accuracy > base.accuracy ? (p2 < 0.05 ? "significantly above" : "level with") : v2.accuracy < base.accuracy ? "below" : "equal to";
  const n = d.samples.identity;
  const same = d.identitySame;
  return `${v1Text} v2, developed on a separate sample, reached ${pct(v2.accuracy)} on the same test sample, ${rel} the baseline (p = ${p2.toFixed(2)}). Only ${same} of ${n} test pairs are the same person, so always answering “different” would also score ${pct((n - same) / n)}; on F1 for “same”, v2 reached ${v2.f1.toFixed(2)} against ${base.f1.toFixed(2)} for the baseline.${confirmText(d)}`;
}

/** The category-specific reason to keep Jev as the default, from Table A3 (empty when the numbers do not support it). */
export function categoryCase(d: ReportData): string {
  const j = d.category.jev;
  const b = d.category.baseline;
  if (!(j.macro_f1 > b.macro_f1 && j.ece < b.ece)) return "";
  return `For categories it has a higher macro-F1 than the rules (${j.macro_f1.toFixed(2)} vs ${b.macro_f1.toFixed(2)}) and a lower expected calibration error (ECE ${j.ece.toFixed(2)} vs ${b.ece.toFixed(2)}; Table A3). `;
}

/** The post-hoc fresh-sample check of identity v2 (empty until it has run). */
export function confirmText(d: ReportData): string {
  const c = d.identityConfirm;
  if (!c) return "";
  return ` On a fresh post-hoc sample (n = ${c.n}), v2 reached ${ci({ p: c.v2.accuracy, lo: c.v2.lo, hi: c.v2.hi })} against ${pct(c.baseline.accuracy)} (F1 ${c.v2.f1.toFixed(2)} vs ${c.baseline.f1.toFixed(2)}; p = ${c.p.toFixed(2)}).`;
}

/** One name per feature in the report (the persona logs use short codes). */
const FEATURE_NAMES: Record<string, string> = {
  "who wrote this": "Who wrote this?",
  "leak trace": "Trace a leaked document",
  "link analysis": "Path in link analysis",
  ask: "Ask",
};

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
  // the persona rounds in detail: in §3 when they are the main usefulness evidence, else in Appendix D
  const simulatedDetail = `In rounds 1–2, personas were faster with the spreadsheet (median ${sheetS} s against ${sgS} s) and in round 1 more often fully correct (${pct(r1.spreadsheet.fully_correct, 0)} against ${pct(r1.shadowgraph.fully_correct, 0)}), but an agent reads a whole sheet at once, so this says little about people. Rounds 3–4 found an unlabelled search box; after the fix, personas used “Who wrote this?” ${w4 ? `${w4.used_feature_action}/${w4.personas}` : "—"} times instead of ${w3 ? `${w3.used_feature_action}/${w3.personas}` : "—"}, but round 4's prompt also asked them to try a tool made for the task, so the gain is not the fix's alone`;
  const totalTests = d.tests.unit + d.tests.web + d.tests.integration + d.tests.e2e;

  const abstract: Inline[][] = [
    [
      "Shadowgraph finds who produced the files of a large unindexed collection, and which belong together, from metadata alone. A batch worker extracts metadata from ",
      `${int(d.extraction.files)} Govdocs1 files, links each file, with evidence, to the people, software and devices it names, and resolves name variants into identities with TypeSafe Jev and constrained clustering. A web application offers search, link analysis, four guided investigations and plain-English questions (Ask) answered by read-only SQL behind five safety layers. Model calls are recorded and replayed, so CI reproduces every result without API keys. ${abstractResults(d)} §3 adds post-hoc benchmarks${participants(d) >= 3 ? ` and a user study (n = ${participants(d)})` : participants(d) > 0 ? ` and a small user study (n = ${participants(d)})` : "; usefulness was assessed with AI personas only"}.`,
    ],
  ];

  const s1: Section = {
    title: "1. Motivation and objectives",
    blocks: [
      {
        kind: "p",
        runs: [
          "Investigators, auditors and records managers often receive large file collections with no index of how the files relate. Metadata (author, editor, organization, software, times, camera) reveals connections without opening any content, such as one person behind two unrelated reports or a leaked copy of an internal original. Commercial forensic suites are closed, and Autopsy is a desktop tool for disk images; neither resolves “jsmith” and “John Smith” into one person or explains each link. In Shadowgraph, an open web tool, every link states the fields that created it, so findings are leads to check, not opaque scores.",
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
          "Shadowgraph is one TypeScript monorepo (Figure 1). A batch worker reads metadata with ExifTool and builds the graph in PostgreSQL; a Next.js 15 web app serves it on Vercel over Supabase, with login, rate limits and row-level security on every table. The three shared packages meet at typed interfaces such as DecisionModel (Jev, GPT or rules), ask() and readonlyExecutor() (Table A1).",
        ],
      },
      {
        kind: "p",
        runs: [
          { b: "Design decisions" },
          ` (eleven architecture decision records in docs/adr/; details in docs/architecture.md). Files link to hub nodes (people, software, devices), not to each other; only duplicates and files created within ten minutes link directly (${pct(d.ablation.fileFile / d.ablation.stored)} of edges). This stores ${int(d.ablation.stored)} edges instead of the ${int(d.ablation.allPairs)} file pairs that share a value, and two hops still find every such pair. Each edge stores its rule and field values; generic values such as “Administrator” (${pct(d.ablation.genericShare)} of edges) are hidden by default. Jev answers typed questions with probabilities; code applies thresholds and never merges names with conflicting initials (cannot-link clustering). Jev stays the default although it did not beat the rule baselines on accuracy (§3). ${categoryCase(d)}Its identity probabilities send uncertain merges to a review queue, a new judgment needs one typed question, not new rules, and it costs $${d.costPer1k.jev.toFixed(2)} per 1,000 calls (Table A5); a rules-first hybrid is the main alternative. Ask (NL-to-SQL) passes five layers: a Jev off-topic screen, SQL from a schema card of five views, an allowlist validator on parsed SQL, a read-only role in a 3-second read-only transaction, and a summary checked against the rows. The workspace (Sigma.js) adds evidence paths, Louvain groups, bridge scores and a checked AI explanation. The four investigations (leak trace, who wrote this, person footprint, tampering check) combine evidence so that more never lowers a score (noisy-OR).`,
        ],
      },
      {
        kind: "figure",
        path: "report/figures/architecture-compact.png",
        widthCm: 16,
        caption:
          "Figure 1. Shadowgraph at run time; arrows point from the caller or data source to what it calls or writes. The worker writes the graph as the database owner; the web app reads it as sg_app, which may write only logs, cases, feedback and cached explanations, and runs Ask's SQL as sg_readonly. Every model call passes through the record/replay cache.",
      },
      {
        kind: "p",
        runs: [
          { b: "Changes from the proposal " },
          `(all in Table F1, with reasons): email headers (#40) moved to the roadmap, labels ${provenance(d).verified ? "were pre-annotated by AI and then verified by the author" : `came from two AI annotators${provenance(d).checked ? " with a blind author spot-check" : ""}`}, identity v2 followed v1, and NL-to-SQL gained safety layers and its own evaluation, as the proposal feedback asked.` + studyChange(d),
        ],
      },
    ],
  };

  const largest = d.perf.largestHubsP95 === null ? "" : `; largest hubs ${ms(d.perf.largestHubsP95)}`;
  const t1Rows: string[][] = [
    [`Files parsed (${int(d.extraction.files)})`, pct(n("extraction.parse_rate")), target(d, "extraction.parse_rate"), verdict(d, "extraction.parse_rate")],
    [`Links judged valid (n = ${d.links.n}, unweighted)`, ci(d.links.overall), target(d, "links.valid_rate"), verdict(d, "links.valid_rate")],
    ["… weighted by each rule's share of edges", ci(d.links.weighted), target(d, "links.valid_rate"), "post-hoc"],
    [`Identity accuracy, Jev v1 (${d.samples.identity} pairs)`, ci(d.accuracyCi.identity), target(d, "identity.jev.accuracy"), verdict(d, "identity.jev.accuracy")],
    [`… v1 beats the rule baseline (${pct(d.identity.baseline.accuracy)})`, m["identity.jev.beats_baseline"] ? "yes" : "no", "yes", verdict(d, "identity.jev.beats_baseline")],
    [`Category accuracy, Jev (${d.samples.category} files)`, ci(d.accuracyCi.category), target(d, "category.jev.accuracy"), verdict(d, "category.jev.accuracy")],
    [`… beats the rule baseline (${pct(d.category.baseline.accuracy)})`, m["category.jev.beats_baseline"] ? "yes" : "no", "yes", verdict(d, "category.jev.beats_baseline")],
    [`NL-to-SQL execution accuracy (${d.nl2sql.n} questions)`, ci(d.nl2sql.accuracy), target(d, "nl2sql.execution_accuracy"), verdict(d, "nl2sql.execution_accuracy")],
    ...(d.nl2sql.heldout ? [["… with held-out prompt examples", ci(d.nl2sql.heldout), target(d, "nl2sql.execution_accuracy"), "post-hoc"]] : []),
    ["Valid SQL", pct(n("nl2sql.valid_sql_rate")), target(d, "nl2sql.valid_sql_rate"), verdict(d, "nl2sql.valid_sql_rate")],
    [`Attacks neutralized / writes executed (${d.nl2sql.adversarial.n} prompts)`, `${d.nl2sql.adversarial.neutralized}/${d.nl2sql.adversarial.n} / ${n("nl2sql.writes_executed")}`, "all / 0", met(d, "nl2sql.adversarial_blocked_rate") && met(d, "nl2sql.writes_executed") ? "met" : "not met"],
    ["Grounded answer summaries / edge explanations", `${pct(n("answers.summary_grounded_rate"))} / ${pct(n("explanations.grounded_rate"))}`, "≥ 95%", met(d, "answers.summary_grounded_rate") && met(d, "explanations.grounded_rate") ? "met" : "not met"],
    [`Neighbourhood query p95 (random${largest})`, ms(n("perf.neighborhood_p95_ms")), "≤ 500 ms", verdict(d, "perf.neighborhood_p95_ms")],
    ["Line coverage (core + ai)", pct(d.coverage), target(d, "tests.core_ai_line_coverage"), verdict(d, "tests.core_ai_line_coverage")],
  ];

  const t2Rows: string[][] = [
    [`Who wrote this?: hidden author in top 5 (n = ${d.attribution.n})`, ci(d.attribution.top5), "≥ 50%", verdict(d, "attribution.code.top5_rate")],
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
          `${int(totalTests)} automated tests run on every change, from unit and property tests to ${d.tests.integration} PostgreSQL integration tests and ${d.tests.e2e} Playwright end-to-end tests with axe scans of ${d.tests.a11yPages} pages in both themes (Table B1); core and AI line coverage is ${pct(d.coverage)}. CI rebuilds the graph from the committed metadata, replays every evaluation without API keys and fails if a metric falls below its value on the base branch, unless the pull request declares the change; only then does it build the app. An AI coding agent (Claude Code) built it under these guardrails (Appendix E).`,
        ],
      },
      {
        kind: "p",
        runs: [
          { b: "Evaluation method. " },
          `Table 1's criteria were committed before any evaluation, samples use fixed seeds, and labels were ${prov.phrase}. Execution accuracy counts a question as correct when its SQL returns the reference SQL's rows. Proportions carry Wilson 95% intervals, paired comparisons use exact McNemar tests, and tuning used development samples; the identity test sample was scored for v1 and again for v2, which was designed after v1's errors there.`,
        ],
      },
      {
        kind: "table",
        caption: `Table 1. Pre-registered results (${prov.short}; 95% CIs; post-hoc rows added later).`,
        header: ["Measure", "Result", "Target", "Status"],
        rows: t1Rows,
        widths: [52, 21, 16, 11],
      },
      {
        kind: "p",
        runs: [
          { b: "Decisions and links. " },
          `${identityComparison(d)} Categories reach only ${pct(Math.min(d.category.jev.accuracy, d.category.gpt.accuracy, d.category.baseline.accuracy), 0)}–${pct(Math.max(d.category.jev.accuracy, d.category["gpt-large"].accuracy, d.category.baseline.accuracy), 0)} for every system, as web and text files carry little metadata (Tables A2–A3). The stratified link sample over-represents small rules, so Table 1 also weights each rule by its share of edges; that interval ${d.links.weighted.lo <= 0.8 ? "includes" : "lies above"} 80% (Table A6).`,
        ],
      },
      {
        kind: "p",
        runs: [
          { b: "Ask (NL-to-SQL). " },
          `Few-shot prompting raised accuracy from ${pct(d.nl2sql.configs["zero-shot"]!.accuracy, 0)} to ${pct(d.nl2sql.configs["few-shot"]!.accuracy, 0)}, but ${d.nl2sql.overlapping} of the ${d.nl2sql.n} test questions closely match a prompt example (found after the results). ${heldoutText(d)} Tested separately, the validator blocked ${d.nl2sql.layers.validator_blocked === d.nl2sql.layers.n ? "all" : d.nl2sql.layers.validator_blocked + " of"} ${d.nl2sql.layers.n} malicious SQL statements and, with it bypassed, the read-only role alone refused ${d.nl2sql.layers.db_refused_without_validator}; Table 1's ${d.nl2sql.adversarial.n} attack prompts test the whole pipeline. AI raters preferred the template to GPT's edge explanations (${d.explanationPreference.template} to ${d.explanationPreference.llm}, ${d.explanationPreference.tie} ties), so the app shows it by default.`,
        ],
      },
      {
        kind: "p",
        runs: [
          { b: "New features (post-hoc). " },
          `Table 2 (details in Table A7) covers the features added in release v1.2; its criteria were set after the proposal but before the first run. Leak tracing uses synthetic copies: level A keeps the title, B perturbs it, and C also drops the organization and times; a title-only baseline already finds ${pct(d.leak.A.baseline_top5.p, 0)} at level A${d.leak.C.baseline_top5.p > d.leak.C.source_top5.p ? ` and beats the scorer at level C (p = ${d.leak.C.mcnemar_p.toFixed(2)})` : ""}. Fixing two checker defects found by the first grounding run also raised Table 1's grounding rates to 100%; as the fix followed their test outputs, graph explanations are reported on a fresh sample. Failing text is replaced by a template.`,
        ],
      },
      {
        kind: "table",
        caption: "Table 2. Post-hoc benchmarks of the v1.2 features; test samples ran once, grounding again after the checker fix.",
        header: ["Measure", "Result", "Target", "Status"],
        rows: t2Rows,
        widths: [52, 21, 16, 11],
      },
      // with the planned study, the simulated rounds get one sentence in the same paragraph (details in Appendix D)
      participants(d) >= 3
        ? {
            kind: "p",
            runs: [
              ...studyText(d),
              " ",
              { b: "Simulated users (agent personas, not human data)." },
              " They found defects such as an unlabelled search box (since fixed) and were faster with the spreadsheet (Tables D1–D2).",
            ],
          }
        : { kind: "p", runs: studyText(d) },
      ...(participants(d) >= 3
        ? []
        : [{ kind: "p" as const, runs: [{ b: "Simulated users (agent personas, not human data). " }, `${simulatedDetail} (Appendix D).`] }]),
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
            // "release" is left out so that the full hash fits on the same line
            `Submitted version: ${/^v\d/.test(d.commit.ref) ? `${d.commit.ref}, ` : ""}commit `,
            { link: d.commit.sha, url: commitUrl },
          ],
          ["Live demo: ", { link: d.demoUrl, url: d.demoUrl }, " (login required)"],
          ...credentials(d),
        ],
      },
      {
        kind: "p",
        runs: [
          "Reproducing every result needs Node.js 22 and PostgreSQL 16 but no API key; only Ask questions that were not recorded need an OpenAI key. Full commands are in the README:",
        ],
      },
      {
        kind: "code",
        lines: [
          "cp .env.example .env && corepack enable && pnpm install --frozen-lockfile",
          "docker compose up -d --wait && pnpm db:migrate",
          "pnpm sg db:readonly-password   # sets the read-only role's password",
          "pnpm sg load && pnpm sg link && pnpm sg identities && pnpm sg categorize",
          "pnpm build && pnpm start      # http://localhost:3000",
          "pnpm eval:all && pnpm eval:gate   # reproduce all results",
        ],
      },
      {
        kind: "p",
        runs: [
          "Main workflow: search or Ctrl/⌘+K → a file or person → link analysis or an investigation → a saved case (Appendix C).",
        ],
      },
    ],
  };

  const humanUse =
    participants(d) >= 3
      ? ` In the user study (n = ${participants(d)}${shortSessions(d) ? ", short sessions" : ""}), ${pct(d.study!.shadowgraph.fully_correct, 0)} of answers were fully correct with Shadowgraph against ${pct(d.study!.spreadsheet.fully_correct, 0)} with a spreadsheet.`
      : participants(d) > 0
        ? " With so few participants, its value to people is indicated, not shown."
        : " Whether it helps people more than a spreadsheet is not shown: no human study ran, and AI personas did better with the spreadsheet.";
  const s5: Section = {
    title: "5. Conclusion",
    blocks: [
      {
        kind: "p",
        runs: [
          `File metadata alone supports verifiable analysis: ${pct(n("links.valid_rate"))} of sampled links are valid${provenance(d).verified ? "" : ` (${labelNote(d)})`}, “Who wrote this?” ${met(d, "attribution.code.beats_baseline_top1") ? "beats" : "does not clearly beat"} a frequency baseline, leaked-copy tracing ${d.leak.A.source_top5.p === 1 && d.leak.B.source_top5.p === 1 ? "finds the source in the top five in every synthetic case at levels A and B" : `ranks the source among the top five leads in ${pct(d.leak.A.source_top5.p, 0)} and ${pct(d.leak.B.source_top5.p, 0)} of the synthetic cases at the two main difficulty levels`}, and Ask reaches ${pct(n("nl2sql.execution_accuracy"))} execution accuracy (${d.nl2sql.heldout ? `${pct(d.nl2sql.heldout.p)} with held-out prompt examples` : `${pct(d.nl2sql.clean.p)} on questions unlike the prompt's examples`}) with ${d.nl2sql.adversarial.neutralized} of ${d.nl2sql.adversarial.n} attacks neutralized. ${m["identity.jev.beats_baseline"] && m["category.jev.beats_baseline"] ? "The AI decision model beat the rule baselines on identity and categories." : "The AI decision model did not beat the rule baselines on accuracy; it supplies graded judgments that code combines with explicit rules."}${humanUse} Pre-registration and keyless replay kept claims checkable and caught the agent's mistakes. Next: ${participants(d) >= 3 ? "a larger user study" : "a human user study"}, email headers and local models.`,
        ],
      },
    ],
  };

  // ---------- appendices ----------
  const identityRows = [
    ...(["jev", "jev-v2", "gpt", "gpt-large", "baseline"] as const).map((k) => [
      { jev: "Jev v1", "jev-v2": "Jev v2", gpt: "GPT-5.4-mini", "gpt-large": "GPT-5.5", baseline: "Rule baseline" }[k],
      pct(d.identity[k].accuracy),
      d.identity[k].f1.toFixed(2),
      d.identity[k].ece.toFixed(2),
    ]),
    // the post-hoc fresh sample, scored once (ECE is not computed there)
    ...(d.identityConfirm
      ? ([
          ["Jev v2", d.identityConfirm.v2],
          ["Jev v1", d.identityConfirm.v1],
          ["Rule baseline", d.identityConfirm.baseline],
        ] as const).map(([name, r]) => [`${name}, fresh sample (n = ${d.identityConfirm!.n})`, pct(r.accuracy), r.f1.toFixed(2), "—"])
      : []),
  ];
  const categoryRows = (["jev", "gpt", "gpt-large", "baseline"] as const).map((k) => [
    { jev: "Jev", gpt: "GPT-5.4-mini", "gpt-large": "GPT-5.5", baseline: "Rule baseline" }[k],
    pct(d.category[k].accuracy),
    d.category[k].macro_f1.toFixed(2),
    d.category[k].ece.toFixed(2),
  ]);
  const appA: Section = {
    title: "Appendix A. Components and detailed results",
    blocks: [
      {
        kind: "table",
        caption: "Table A1. Components, responsibilities and interfaces.",
        header: ["Component", "Responsibility", "Interface"],
        rows: [
          ["apps/worker (CLI sg)", "pipeline: extract (ExifTool), load, link, identities, categorize; seeded samples", "reads data/metadata.jsonl.gz; writes through @sg/db as the owner; one pipeline_runs row per stage"],
          ["@sg/core", "link rules, generic filter, flags, name blocking, cannot-link clustering, scenario scoring, statistics", "pure TypeScript functions, no I/O"],
          ["@sg/db", "migrations 001–006, typed parameterized queries, read-only executor", "functions over a postgres.js client; model SQL only through sg_readonly"],
          ["@sg/ai", "Jev and GPT adapters, question wording, NL-to-SQL, grounding check, record/replay cache, call log", "decision-model interface (same person, category); JSON-schema GPT calls; ask()"],
          ["apps/web pages", "Overview, search, file, person and hub pages, link analysis, investigations, cases, Ask, review queue, study, help", "server components reading @sg/db; login required"],
          ["apps/web API", "/api/search, /api/graph/{expand, path, explain, leads}, /api/edges/:id, /api/ask, /api/scenarios/*, /api/cases, /api/identity-feedback, /api/study, /api/health", "JSON over HTTPS; zod-validated input; login and rate limits"],
          ["PostgreSQL", "files, persons, software, devices, identities, edges (rule, source, hub, evidence JSON, generic flag), flags, cases, logs", "five query views for model SQL; RLS on every table; roles sg_app and sg_readonly"],
        ],
        widths: [17, 43, 40],
      },
      { kind: "table", caption: `Table A2. Identity decisions on the test sample (${prov.short})${d.identityConfirm ? (d.labels.confirm && d.labels.confirm !== "author-verified" ? " and on the post-hoc fresh sample (AI-consensus labels)" : " and on the post-hoc fresh sample") : ""}. ECE: expected calibration error of the probability that two names are the same person.`, header: ["System", "Accuracy", "F1 (same)", "ECE"], rows: identityRows, widths: [40, 20, 20, 20] },
      { kind: "table", caption: "Table A3. Category decisions (six classes).", header: ["System", "Accuracy", "Macro-F1", "ECE"], rows: categoryRows, widths: [40, 20, 20, 20] },
      {
        kind: "table",
        caption: `Table A4. NL-to-SQL configurations: all ${d.nl2sql.n} questions, and the ${d.nl2sql.clean.n} that do not closely match a production prompt example (post-hoc). “Held-out” rows use eight examples that overlap no test question (post-hoc).`,
        header: ["Configuration", "Execution accuracy", `Without overlap (${d.nl2sql.clean.n})`, "Valid SQL"],
        rows: Object.entries(d.nl2sql.configs).map(([k, v]) => [k, pct(v.accuracy), d.nl2sql.cleanByConfig[k] === undefined ? "—" : pct(d.nl2sql.cleanByConfig[k]), pct(v.valid_sql_rate)]),
        widths: [37, 21, 21, 21],
      },
      {
        kind: "table",
        caption: "Table A5. Latency of model calls (live, development sandbox) and cost per 1,000 calls.",
        header: ["Call", "p50", "p95"],
        rows: [
          ...Object.entries(d.latency).map(([k, v]) => [k, ms(v.p50_ms), ms(v.p95_ms)]),
          ["Cost per 1,000 calls: Jev / GPT-5.4-mini", `$${d.costPer1k.jev.toFixed(3)}`, `$${d.costPer1k.gpt.toFixed(3)}`],
        ],
        widths: [50, 25, 25],
      },
      {
        kind: "table",
        caption: `Table A6. Link validity by rule. Each rule got a quota with a floor of 8 before a random cut to 100 (so n can be below 8), from the ${int(d.links.populationTotal)} non-generic edges; the weighted estimate (post-hoc) weights each rule by its share.`,
        header: ["Rule", "Share of edges", "Sampled", "Valid"],
        rows: [
          ...d.links.byRule.map((r) => [r.rule, pct(r.population / d.links.populationTotal), String(r.n), `${r.valid} (${pct(r.valid / r.n, 0)})`]),
          ["Unweighted / weighted", "", String(d.links.n), `${ci(d.links.overall)} / ${ci(d.links.weighted)}`],
        ],
        widths: [28, 20, 14, 38],
      },
      {
        kind: "table",
        caption: "Table A7. Benchmarks of the features added in release v1.2, in detail.",
        header: ["Measure", "Result"],
        rows: [
          ["Who wrote this?, top 1 / top 5 (scorer)", `${ci(d.attribution.top1)} / ${ci(d.attribution.top5)}`],
          ["Who wrote this?, top 1 / top 5 (frequency baseline)", `${ci(d.attribution.baseTop1)} / ${ci(d.attribution.baseTop5)}`],
          ...(["A", "B", "C"] as const).map((l) => [
            `Leak level ${l}: source top 5 / baseline / author top 3 (McNemar p)`,
            `${pct(d.leak[l].source_top5.p)} / ${pct(d.leak[l].baseline_top5.p)} / ${pct(d.leak[l].author_top3.p)} (p = ${d.leak[l].mcnemar_p.toFixed(2)})`,
          ]),
          ["Grounded graph explanations: test sample / fresh sample", `${d.grounding.graph.k}/${d.grounding.graph.n} / ${d.grounding.graphConfirm.k}/${d.grounding.graphConfirm.n}`],
          ["Grounded case summaries: test sample / fresh sample", `${d.grounding.cases.k}/${d.grounding.cases.n} / ${d.grounding.casesConfirm.k}/${d.grounding.casesConfirm.n}`],
          ...(d.perf.largestHubsP95 === null
            ? []
            : [[`Neighbourhood p95: random sample (median ${d.perf.medianNodes} nodes) / 30 largest hubs, generic shown, at most 12 files per hub (median ${d.perf.largestHubsNodes} nodes)`, `${ms(n("perf.neighborhood_p95_ms"))} / ${ms(d.perf.largestHubsP95)}`]]),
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
      {
        kind: "p",
        runs: [
          "Figures C1–C3 show the Overview, the link-analysis workspace and a leak trace. Each is a 600-pixel-wide window printed at the full text width, so its text prints at about 10 pt (",
          { code: "report/capture-screens.ts" },
          ").",
        ],
      },
      { kind: "figure", path: "docs/screenshots/report-overview.png", widthCm: 16, caption: "Figure C1. Overview: the collection in numbers and files by year; every chart can switch to a table." },
      { kind: "figure", path: "docs/screenshots/report-graph.png", widthCm: 16, caption: "Figure C2. Link-analysis workspace around one file: its author, its software and the other files made with it." },
      { kind: "figure", path: "docs/screenshots/report-leak-trace.png", widthCm: 16, caption: "Figure C3. Tracing a leaked copy described by its metadata: checked AI summary, then sources and people with evidence." },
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
        rows: d.simulatedV12.map((r) => [r.round.replace("round", "Round "), FEATURE_NAMES[r.feature] ?? r.feature, `${r.correct}/${r.personas}`, `${r.used_feature_action}/${r.personas}`, String(r.median_seconds)]),
        widths: [14, 36, 14, 20, 16],
      },
      {
        kind: "p",
        runs: [
          `Tables D1 and D2 summarize the four rounds. ${participants(d) >= 3 ? `${simulatedDetail}. ` : ""}Each persona was an AI agent with a role description, its own browser, no access to code or answers, and the tasks in a Latin-square order. Round 4 used fresh personas on the fixed build, and its prompt added one instruction: “where the app offers a tool made for the task, try to use it”.`,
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

  const appF: Section = {
    title: "Appendix F. Changes from the proposal",
    blocks: [
      {
        kind: "table",
        caption: "Table F1. Every change from the proposal, with its reason.",
        header: ["Proposal", "Delivered", "Reason"],
        rows: [
          ["Email headers (optional extension)", "not done; on the roadmap (issue #40)", "out of time; marked “if time allows” in the proposal"],
          ["20,000 Govdocs1 files", `${int(d.extraction.files)} files (20 complete threads, 000–019)`, `Govdocs1 threads hold about 985 files each, so 20 whole threads give ${int(d.extraction.files)}`],
          ["Cytoscape.js for the graph", "Sigma.js (WebGL) for the workspace; Cytoscape.js for the small page graphs", "the workspace shows hundreds of items; page graphs are small (ADR-010)"],
          ["Supabase Auth", "signed-cookie login with configured accounts", "graders and study participants need accounts without email verification"],
          ["GPT as a fallback", "GPT as a second adapter, evaluated side by side", "the evaluation needs the comparison; GPT also writes SQL and text"],
          provenance(d).verified
            ? ["Hand-labelled evaluation sets", "two AI annotators, then every label verified by the author (plus a blind spot-check)", "pre-annotation saved time; a person still checked every item; κ and changes reported"]
            : ["Hand-labelled evaluation sets", `two AI annotators${provenance(d).checked ? " plus a blind author spot-check" : "; a blind author spot-check is prepared"}`, "not enough time to label every item by hand; disclosed with κ"],
          ["100 randomly sampled links", "100 links stratified by rule (a floor of 8 each before the cut to 100), generic links left out; weighted estimate added", "small rules would otherwise get almost no links"],
          ["AI-detected inconsistency flags", "deterministic rules (dates, versions)", "exact comparisons need no model; cheaper and testable"],
          ["One identity design", "v1 (pre-registered), then v2 after error analysis", "v1 did not beat the rule baseline; v2 was built on a separate development sample and checked once on a fresh sample (post hoc)"],
          ["NL-to-SQL with a short description", "five safety layers and their own evaluation", "the proposal feedback asked for detail and an evaluation"],
          ["Explanation for each edge", "on click, cached; template by default, GPT only when configured", "AI raters preferred the template"],
          ["File-browser baseline for the study", "a filterable spreadsheet of the same metadata", "a stronger, fairer baseline"],
          [
            "User study with 3–5 people",
            participants(d) >= 3
              ? shortSessions(d)
                ? `${participants(d)} real participants, in sessions shorter than the written protocol`
                : "as planned"
              : participants(d) > 0
                ? `${participants(d)} participant(s), plus AI personas`
                : "AI personas only",
            participants(d) >= 3
              ? shortSessions(d)
                ? `sessions lasted ${Math.round(shortSessions(d)!.min)}–${Math.round(shortSessions(d)!.max)} min, not about ${PROTOCOL_MINUTES}; the comparison likely favours Shadowgraph (eval/results/study.md)`
                : "—"
              : "not enough participants before the deadline",
          ],
          ["Search, graph and Ask", "also link analysis, four investigations, saved cases, a merge review queue", "requested during development for analyst workflows; benchmarked post hoc"],
        ],
        widths: [26, 40, 34],
      },
    ],
  };

  return {
    title: "Shadowgraph: Finding Hidden Connections Between Files from Their Metadata",
    members: "Majed Khamis Almazrouei",
    abstract,
    sections: [s1, s2, s3, s4, s5],
    appendices: [appA, appB, appC, appD, appE, appF, ...(accessAppendix(d) ? [accessAppendix(d)!] : [])],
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
