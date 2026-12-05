/**
 * Re-runs every evaluation. With AI_CACHE_MODE=replay no API key is needed and all AI metrics are
 * reproduced from eval/cache. Requires the local database built by the README pipeline.
 * --skip-perf skips timing measurements (machine-dependent; used in CI).
 */
import { execFileSync } from "node:child_process";

const steps = [
  "eval-extraction",
  "eval-author-check",
  "eval-links",
  "eval-decisions",
  "eval-identity-dev",
  "eval-identity-confirm",
  "eval-nl2sql",
  "eval-nl2sql-overlap",
  "eval-explanations",
  "eval-ablation",
  "eval-attribution",
  "eval-leak",
  "eval-graph-ai",
  "eval-graph-ai --confirm",
  "eval-study",
];
if (!process.argv.includes("--skip-perf")) steps.push("eval-perf");
// last, so the met/not-met table always matches the metrics just written
steps.push("gate --targets");
for (const s of steps) {
  const t0 = Date.now();
  const [script, ...args] = s.split(" ");
  execFileSync("npx", ["tsx", `eval/scripts/${script}.ts`, ...args], {
    stdio: ["ignore", "ignore", "inherit"],
  });
  console.log(`${s.padEnd(20)} ok (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
