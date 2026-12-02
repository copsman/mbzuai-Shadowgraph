/**
 * Is a pull request's head commit ready to merge? Checks BOTH kinds of GitHub signals:
 *   - check runs (GitHub Actions: CI `test`, `conventions`, …)
 *   - commit statuses (external services: the Vercel deployment reports here, NOT as a check run)
 * Usage: pnpm repo:merge-ready <pr-number>   (uses the `gh` CLI; exits 1 unless everything succeeded)
 */
import { execFileSync } from "node:child_process";

export interface CheckRun {
  name: string;
  status: string;
  conclusion: string | null;
}
export interface CommitStatus {
  context: string;
  state: string;
  description?: string | null;
}

export function mergeReadiness(
  checks: CheckRun[],
  statuses: CommitStatus[],
  required: string[] = ["test", "conventions", "Vercel"],
): { ready: boolean; problems: string[] } {
  const problems: string[] = [];
  // All runs are for the PR's head commit. A cancelled run is superseded when another run of the same check on
  // that commit was not cancelled (e.g. editing the PR re-runs a workflow and cancels the earlier run). That
  // other run then decides: success passes, anything else still blocks.
  const superseded = (c: CheckRun) =>
    c.conclusion === "cancelled" &&
    checks.some((o) => o !== c && o.name === c.name && o.conclusion !== "cancelled");
  for (const c of checks) {
    if (superseded(c)) continue;
    if (c.status !== "completed") problems.push(`check "${c.name}" is ${c.status}`);
    else if (!["success", "neutral", "skipped"].includes(c.conclusion ?? ""))
      problems.push(`check "${c.name}" ${c.conclusion}`);
  }
  // the newest status per context wins (GitHub lists newest first)
  const latest = new Map<string, CommitStatus>();
  for (const s of statuses) if (!latest.has(s.context)) latest.set(s.context, s);
  for (const s of latest.values())
    if (s.state !== "success")
      problems.push(
        `status "${s.context}" is ${s.state}${s.description ? ` (${s.description})` : ""}`,
      );
  const seen = new Set([...checks.map((c) => c.name), ...latest.keys()]);
  for (const r of required) if (!seen.has(r)) problems.push(`required "${r}" has not reported yet`);
  return { ready: problems.length === 0, problems };
}

export type Run = (args: string[]) => string;

/**
 * Reads a PR's head commit, check runs and commit statuses through the `gh` CLI. Every jq expression is wrapped in
 * an array so the output is always JSON (gh prints a bare string result without quotes).
 */
export function readPrSignals(pr: string, repo: string, run: Run) {
  const json = <T>(path: string, jq: string): T =>
    JSON.parse(run(["api", path, "--jq", `[${jq}]`]))[0] as T;
  const sha = json<string>(`repos/${repo}/pulls/${pr}`, ".head.sha");
  const checks = json<CheckRun[]>(
    `repos/${repo}/commits/${sha}/check-runs?per_page=100`,
    "[.check_runs[] | {name, status, conclusion}]",
  );
  const statuses = json<CommitStatus[]>(
    `repos/${repo}/commits/${sha}/statuses?per_page=100`,
    "[.[] | {context, state, description}]",
  );
  return { sha, checks, statuses };
}

if (process.argv[1]?.endsWith("merge-ready.ts")) {
  const pr = process.argv[2];
  const repo = process.env.GITHUB_REPOSITORY ?? "copsman/mbzuai-Shadowgraph";
  if (!pr) {
    console.error("usage: pnpm repo:merge-ready <pr-number>");
    process.exit(2);
  }
  const { sha, checks, statuses } = readPrSignals(pr, repo, (args) =>
    execFileSync("gh", args, { encoding: "utf8" }),
  );
  const r = mergeReadiness(checks, statuses);
  console.log(`PR #${pr} @ ${sha.slice(0, 7)}: ${r.ready ? "READY to merge" : "NOT ready"}`);
  for (const p of r.problems) console.log(`  ✖ ${p}`);
  process.exit(r.ready ? 0 : 1);
}
