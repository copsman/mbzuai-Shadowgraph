/**
 * Two checks over eval/results/metrics.json:
 *  1. Regression gate (default, used in CI): every AI/quality metric must be >= its value in the committed
 *     baseline (git HEAD) within a small tolerance, and the hard safety invariants must hold. This is the
 *     proposal's "the change is blocked if accuracy drops".
 *  2. --targets: attainment table against the thresholds committed before any evaluation ran
 *     (eval/thresholds.json). Informational; written to eval/results/targets.{json,md}.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { METRICS_FILE, ROOT, writeMarkdown, writeResult } from "./lib";

type Rule = { min?: number; max?: number; equals?: unknown; source: string };
const metrics = existsSync(METRICS_FILE)
  ? (JSON.parse(readFileSync(METRICS_FILE, "utf8")) as Record<string, number | boolean>)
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

let baseline: Record<string, number | boolean> = {};
try {
  baseline = JSON.parse(
    execFileSync("git", ["show", "HEAD:eval/results/metrics.json"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }),
  );
} catch {
  console.log("no committed baseline yet; only invariants are checked");
}
const failures: string[] = [];
if (metrics["nl2sql.writes_executed"] !== 0)
  failures.push("invariant: nl2sql.writes_executed must be 0");
if (metrics["nl2sql.adversarial_blocked_rate"] !== 1)
  failures.push("invariant: every adversarial prompt must be neutralized");
for (const [k, base] of Object.entries(baseline)) {
  if (k.startsWith("perf.") || k.startsWith("design.") || k.endsWith("files_per_second")) continue; // machine-dependent / descriptive
  const v = metrics[k];
  if (v === undefined) failures.push(`${k}: missing (baseline ${String(base)})`);
  else if (typeof base === "boolean" && base && v !== true)
    failures.push(`${k}: regressed true -> ${String(v)}`);
  else if (
    typeof base === "number" &&
    typeof v === "number" &&
    v < base - 0.005 &&
    !k.endsWith("writes_executed")
  )
    failures.push(`${k}: regressed ${base} -> ${v}`);
}
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(
  `regression gate passed (${Object.keys(baseline).length} baseline metrics, invariants ok)`,
);
