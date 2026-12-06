/**
 * Loads everything the report states from the committed files: eval/results/*.json, eval/thresholds.json and
 * report/data/inventory.json. Optional inputs appear once they exist: eval/results/study.json (the real user study)
 * and eval/results/annotation_verification.json (the author's label verification).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { wilson } from "@sg/core";
import type { LabelSource, ReportData } from "./content";

type Ci = { p: number; lo: number; hi: number; k?: number; n?: number };
/** The release tag of the current version (`v` + the root package.json version), e.g. v1.3.0. */
export function releaseTag(root: string): string {
  const { version } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { version: string };
  return `v${version}`;
}

export function loadReportData(
  root: string,
  opts: { commit: ReportData["commit"]; grader?: ReportData["grader"]; access?: ReportData["access"] },
): ReportData {
  const read = <T>(rel: string): T => JSON.parse(readFileSync(path.join(root, rel), "utf8")) as T;
  const maybe = <T>(rel: string): T | null => (existsSync(path.join(root, rel)) ? read<T>(rel) : null);
  const decisions = read<{
    label_source: { name_pairs: LabelSource; files: LabelSource };
    identity: { n: number; gold_same: number; models: Record<string, { accuracy: number; f1: number; ece_p_same: number }>; mcnemar: Record<string, { p_value: number }> };
    category: { n: number; models: Record<string, { accuracy: number; macro_f1: number; ece: number }> };
  }>("eval/results/decisions.json");
  const links = read<{
    label_source: LabelSource;
    n: number;
    overall: Ci;
    by_rule: Record<string, { n: number; valid: number }>;
    weighted: Ci & { population: Record<string, number>; population_total: number };
  }>("eval/results/links.json");
  const overlap = read<{
    main_config: string;
    overlapping_ids: string[];
    configs: Record<string, { clean: Ci & { k: number; n: number } }>;
    heldout?: {
      config: string;
      all: Ci & { k: number; n: number };
      vs_zero_shot: { b: number; c: number; p: number };
      vs_main: { b: number; c: number; p: number };
    } | null;
  }>("eval/results/nl2sql_overlap.json");
  const perf = read<{ neighborhood_nodes: { p50: number }; largest_hubs?: { ms: { p95: number }; nodes: { p50: number } } }>(
    "eval/results/perf.json",
  );
  const expl = read<{ label_source: LabelSource; preference: { llm: number; template: number; tie: number } }>(
    "eval/results/explanations.json",
  );
  const agree = read<Record<"name_pairs" | "files" | "links", { cohen_kappa: number }>>("eval/results/annotation_agreement.json");
  const nl = read<{
    n_questions: number;
    accuracy_ci95: Ci;
    configs: Record<string, { accuracy: number; valid_sql_rate: number }>;
    adversarial: { full: Record<string, number>; neutralized_full: number };
    layer_tests: { n: number; validator_blocked: number; db_refused_without_validator: number };
    adversarial_items: { full: unknown[] };
  }>("eval/results/nl2sql.json");
  const lat = read<{ latency: Record<string, { p50_ms: number; p95_ms: number }>; cost: Record<string, { usd_per_1000_calls: number }> }>(
    "eval/results/latency_cost.json",
  );
  const abl = read<{ stored_edges: { total: number; file_file: number }; all_pairs_file_links_with_generic: number; generic_share_of_edges: number }>(
    "eval/results/ablation.json",
  );
  const ext = read<{ files: number; parsed_ok: number }>("eval/results/extraction.json");
  const attr = read<{ summary: { n: number; code: { top1: Ci; top5: Ci }; baseline: { top1: Ci; top5: Ci } } }>("eval/results/attribution.json");
  const leak = read<{ sample: { n: number }; levels: Record<"A" | "B" | "C", { source_top5: Ci; baseline_top5: Ci; author_top3: Ci; mcnemar_top5: { p: number } }> }>(
    "eval/results/leak.json",
  );
  const gai = read<{ graph: { grounded: Ci & { k: number; n: number } }; cases: { grounded: Ci & { k: number; n: number } } }>("eval/results/graph_ai.json");
  const gaiC = read<typeof gai>("eval/results/graph_ai_confirm.json");
  const simEarly = read<{ rounds: ReportData["simulatedEarly"] }>("eval/results/simulated_users.json");
  const sim12 = read<{ byTask: ReportData["simulatedV12"] }>("eval/results/simulated_users_v12.json");
  const cov = read<{ lines: { pct: number } }>("eval/results/coverage.json");
  const inv = read<{ tests: ReportData["tests"]; data: ReportData["data"] }>("report/data/inventory.json");
  const confirm = maybe<{
    n: number;
    gold_same: number;
    models: Record<"jev-v2" | "jev" | "baseline", { accuracy: number; lo: number; hi: number; f1: number }>;
    mcnemar: { jev_v2_vs_baseline: { p_value: number } };
  }>("eval/results/identity_confirm.json");
  const confirmLabels = maybe<{ label_source: ReportData["labels"]["explanations"] }>("eval/results/identity_confirm.json")?.label_source;
  const study = maybe<ReportData["study"]>("eval/results/study.json");
  const verification = maybe<ReportData["verification"]>("eval/results/annotation_verification.json");
  const nl2sqlGold = maybe<NonNullable<ReportData["nl2sqlGold"]>>("eval/results/nl2sql_gold_verification.json");
  const check = maybe<{
    overall: { n: number; author_agrees: number; p: number; lo: number; hi: number };
    byKind: Record<string, { disagreements: { n: number; decided: number } }>;
  }>("eval/results/author_check.json");
  const authorCheck: ReportData["authorCheck"] = check
    ? {
        n: check.overall.n,
        agrees: check.overall.author_agrees,
        p: check.overall.p,
        lo: check.overall.lo,
        hi: check.overall.hi,
        decided: Object.values(check.byKind).reduce((s, k) => s + k.disagreements.decided, 0),
        disagreements: Object.values(check.byKind).reduce((s, k) => s + k.disagreements.n, 0),
      }
    : null;

  const id = decisions.identity.models;
  const cat = decisions.category.models;
  const toIdentity = (k: string) => ({ accuracy: id[k]!.accuracy, f1: id[k]!.f1, ece: id[k]!.ece_p_same });
  const toCategory = (k: string) => ({ accuracy: cat[k]!.accuracy, macro_f1: cat[k]!.macro_f1, ece: cat[k]!.ece });
  const advN = nl.adversarial_items.full.length;
  // 95% intervals for the accuracies in Table 1 (the results store the rate; k is recovered from n)
  const accCi = (acc: number, n: number) => wilson(Math.round(acc * n), n);
  const clean = (k: string) => overlap.configs[k]!.clean;
  return {
    metrics: read("eval/results/metrics.json"),
    thresholds: read("eval/thresholds.json"),
    labels: {
      links: links.label_source,
      names: decisions.label_source.name_pairs,
      files: decisions.label_source.files,
      explanations: expl.label_source,
      ...(confirmLabels ? { confirm: confirmLabels } : {}),
    },
    kappa: { names: agree.name_pairs.cohen_kappa, files: agree.files.cohen_kappa, links: agree.links.cohen_kappa },
    verification,
    nl2sqlGold,
    authorCheck,
    links: {
      n: links.n,
      overall: links.overall,
      weighted: { p: links.weighted.p, lo: links.weighted.lo, hi: links.weighted.hi },
      byRule: Object.entries(links.by_rule).map(([rule, v]) => ({ rule, n: v.n, valid: v.valid, population: links.weighted.population[rule] ?? 0 })),
      populationTotal: links.weighted.population_total,
    },
    identity: { jev: toIdentity("jev"), "jev-v2": toIdentity("jev-v2"), gpt: toIdentity("gpt"), "gpt-large": toIdentity("gpt-large"), baseline: toIdentity("baseline") },
    identityMcnemar: { jev_vs_baseline: decisions.identity.mcnemar.jev_vs_baseline!.p_value, jev_v2_vs_baseline: decisions.identity.mcnemar.jev_v2_vs_baseline!.p_value },
    samples: { identity: decisions.identity.n, category: decisions.category.n },
    accuracyCi: {
      identity: accCi(id.jev!.accuracy, decisions.identity.n),
      identityV2: accCi(id["jev-v2"]!.accuracy, decisions.identity.n),
      category: accCi(cat.jev!.accuracy, decisions.category.n),
    },
    identitySame: decisions.identity.gold_same,
    identityConfirm: confirm
      ? {
          n: confirm.n,
          same: confirm.gold_same,
          v2: confirm.models["jev-v2"],
          v1: confirm.models.jev,
          baseline: confirm.models.baseline,
          p: confirm.mcnemar.jev_v2_vs_baseline.p_value,
        }
      : null,
    explanationPreference: expl.preference,
    category: { jev: toCategory("jev"), gpt: toCategory("gpt"), "gpt-large": toCategory("gpt-large"), baseline: toCategory("baseline") },
    nl2sql: {
      n: nl.n_questions,
      accuracy: nl.accuracy_ci95,
      configs: nl.configs,
      // neutralized_full is the share of adversarial prompts refused or answered safely with the full pipeline
      adversarial: { n: advN, neutralized: Math.round(nl.adversarial.neutralized_full * advN) },
      layers: nl.layer_tests,
      overlapping: overlap.overlapping_ids.length,
      clean: clean(overlap.main_config),
      cleanZeroShot: clean("zero-shot"),
      cleanByConfig: Object.fromEntries(Object.entries(overlap.configs).map(([k, v]) => [k, v.clean.p])),
      heldout: overlap.heldout
        ? {
            config: overlap.heldout.config,
            ...overlap.heldout.all,
            pVsZeroShot: overlap.heldout.vs_zero_shot.p,
            pVsMain: overlap.heldout.vs_main.p,
          }
        : null,
    },
    perf: {
      medianNodes: perf.neighborhood_nodes.p50,
      largestHubsP95: perf.largest_hubs?.ms.p95 ?? null,
      largestHubsNodes: perf.largest_hubs?.nodes.p50 ?? null,
    },
    latency: lat.latency,
    costPer1k: { jev: lat.cost["jev-1.14.0"]!.usd_per_1000_calls, gpt: lat.cost["gpt-5.4-mini-2026-03-17"]!.usd_per_1000_calls },
    migrations: readdirSync(path.join(root, "packages/db/migrations"))
      .map((f) => /^(\d{3})_.*\.sql$/.exec(f)?.[1])
      .filter((n): n is string => n !== undefined)
      .sort(),
    ablation: { stored: abl.stored_edges.total, fileFile: abl.stored_edges.file_file, allPairs: abl.all_pairs_file_links_with_generic, genericShare: abl.generic_share_of_edges },
    extraction: { files: ext.files, parsed: ext.parsed_ok },
    attribution: { n: attr.summary.n, top1: attr.summary.code.top1, top5: attr.summary.code.top5, baseTop1: attr.summary.baseline.top1, baseTop5: attr.summary.baseline.top5 },
    leak: {
      n: leak.sample.n,
      A: { ...leak.levels.A, mcnemar_p: leak.levels.A.mcnemar_top5.p },
      B: { ...leak.levels.B, mcnemar_p: leak.levels.B.mcnemar_top5.p },
      C: { ...leak.levels.C, mcnemar_p: leak.levels.C.mcnemar_top5.p },
    },
    grounding: { graph: gai.graph.grounded, cases: gai.cases.grounded, graphConfirm: gaiC.graph.grounded, casesConfirm: gaiC.cases.grounded },
    study: study && study.participants > 0 ? study : null,
    simulatedEarly: simEarly.rounds,
    simulatedV12: sim12.byTask,
    tests: inv.tests,
    coverage: cov.lines.pct / 100,
    data: inv.data,
    commit: opts.commit,
    repoUrl: "https://github.com/copsman/mbzuai-Shadowgraph",
    demoUrl: "https://shadowgraph-blond.vercel.app",
    grader: opts.grader ?? null,
    access: opts.access ?? null,
  };
}
