/**
 * AI/quality regression gate (CI). Compares eval/results/metrics.json with the thresholds that were
 * committed before any evaluation ran (eval/thresholds.json). Fails on any measured metric below its
 * threshold. With --strict (used at release), a missing metric also fails.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { METRICS_FILE, ROOT } from "./lib";

type Rule = { min?: number; max?: number; equals?: unknown; source: string };
const thresholds = JSON.parse(
  readFileSync(path.join(ROOT, "eval/thresholds.json"), "utf8"),
) as Record<string, Rule | string>;
const metrics = existsSync(METRICS_FILE)
  ? (JSON.parse(readFileSync(METRICS_FILE, "utf8")) as Record<string, unknown>)
  : {};
const strict = process.argv.includes("--strict");

let failed = 0;
const rows: string[] = [];
for (const [key, rule] of Object.entries(thresholds)) {
  if (key.startsWith("$") || typeof rule === "string") continue;
  const v = metrics[key];
  let status: string;
  if (v === undefined || v === null) {
    status = strict ? "FAIL (missing)" : "pending";
    if (strict) failed++;
  } else if (rule.min !== undefined && !(Number(v) >= rule.min)) {
    status = `FAIL (< ${rule.min})`;
    failed++;
  } else if (rule.max !== undefined && !(Number(v) <= rule.max)) {
    status = `FAIL (> ${rule.max})`;
    failed++;
  } else if (rule.equals !== undefined && v !== rule.equals) {
    status = `FAIL (!= ${String(rule.equals)})`;
    failed++;
  } else status = "pass";
  rows.push(`${status.padEnd(16)} ${key.padEnd(38)} ${v === undefined ? "—" : String(v)}`);
}
console.log(rows.join("\n"));
if (failed) {
  console.error(`\n${failed} threshold(s) not met`);
  process.exit(1);
}
console.log("\nall measured thresholds met");
