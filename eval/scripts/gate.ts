/**
 * Two checks over eval/results/metrics.json:
 *  1. Regression gate (default, used in CI): every AI/quality metric must be >= its value in the base, and the hard
 *     safety invariants must hold. This is the proposal's "the change is blocked if accuracy drops".
 *     `--base <ref>` names the base: CI passes the pull request's target commit, or the previous commit of a push.
 *     Without it the base is HEAD (local use: compares the working tree with the last commit). A drop passes only
 *     when eval/results/metric-changes.json declares it (see regression.ts).
 *  2. --targets: attainment table against the thresholds committed before any evaluation ran
 *     (eval/thresholds.json). Informational; written to eval/results/targets.{json,md}.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { METRICS_FILE, ROOT, writeMarkdown, writeResult } from "./lib";
import { baseRef, regressionGate, type MetricChanges, type Metrics } from "./regression";

type Rule = { min?: number; max?: number; equals?: unknown; source: string };
const metrics = existsSync(METRICS_FILE)
  ? (JSON.parse(readFileSync(METRICS_FILE, "utf8")) as Metrics)
  : {};

if (process.argv.includes("--targets")) {
  const thresholds = JSON.parse(
    readFileSync(path.join(ROOT, "eval/thresholds.json"), "utf8"),
  ) as Record<string, Rule | string>;
  const rows = Object.entries(thresholds)
    .filter(([k, r]) => !k.startsWith("$") && typeof r !== "string")
    .map(([key, r]) => {
      const rule = r as Rule;
      const v = metrics[key];
      const met =
        v === undefined
          ? null
          : rule.min !== undefined
            ? Number(v) >= rule.min
            : rule.max !== undefined
              ? Number(v) <= rule.max
              : v === rule.equals;
      return {
        metric: key,
        value: v ?? null,
        target:
          rule.min !== undefined
            ? `>= ${rule.min}`
            : rule.max !== undefined
              ? `<= ${rule.max}`
              : `= ${String(rule.equals)}`,
        source: rule.source,
        met,
      };
    });
  writeResult("targets", rows);
  writeMarkdown(
    "targets",
    `# Pre-registered targets\n\n| Metric | Value | Target | Source | Met |\n|---|---|---|---|---|\n${rows.map((r) => `| ${r.metric} | ${r.value ?? "—"} | ${r.target} | ${r.source} | ${r.met === null ? "pending" : r.met ? "yes" : "**no**"} |`).join("\n")}\n`,
  );
  for (const r of rows)
    console.log(
      `${String(r.met === null ? "pending" : r.met ? "met" : "NOT MET").padEnd(8)} ${r.metric.padEnd(36)} ${String(r.value)}  (${r.target})`,
    );
  process.exit(0);
}

const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

const i = process.argv.indexOf("--base");
const ref = baseRef(i >= 0 ? process.argv[i + 1] : undefined);
let commit: string;
try {
  commit = git("rev-parse", "--verify", "--quiet", `${ref}^{commit}`).trim();
} catch {
  // never pass silently against nothing: a CI checkout without the base commit must fail here
  console.error(
    `regression gate: base ${ref} is not a commit in this checkout (fetch more history, e.g. fetch-depth: 0)`,
  );
  process.exit(1);
}
let base: Metrics | null = null;
try {
  base = JSON.parse(git("show", `${commit}:eval/results/metrics.json`)) as Metrics;
} catch {
  console.log(`no metrics.json at base ${ref}; only the invariants are checked`);
}
const changesFile = path.join(ROOT, "eval/results/metric-changes.json");
const changes = existsSync(changesFile)
  ? (JSON.parse(readFileSync(changesFile, "utf8")) as MetricChanges)
  : {};

const r = regressionGate(metrics, base, changes);
for (const d of r.declared) console.log(`declared change  ${d}`);
for (const n of r.notes) console.log(n);
if (!r.ok) {
  console.error(r.failures.join("\n"));
  console.error(
    `regression gate failed against ${ref} (${commit.slice(0, 7)}). A drop that is intended must be declared in eval/results/metric-changes.json.`,
  );
  process.exit(1);
}
console.log(
  `regression gate passed against ${ref} (${commit.slice(0, 7)}): ${Object.keys(base ?? {}).length} base metrics, invariants ok`,
);
