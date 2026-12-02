/**
 * Pull-request gate (.github/workflows/conventions.yml): branch name, Conventional Commit title,
 * tests included for feat/fix, author labels, and linked issues moved to "In review".
 */
import { appendFileSync } from "node:fs";
import {
  authorLabels,
  checkBranch,
  checkTestsIncluded,
  checkTitle,
  closingRefs,
} from "./conventions";
import { client, type Issue } from "./github";

const gh = client();
const pr = Number(process.env.PR_NUMBER);
const branch = process.env.PR_BRANCH ?? "";
const title = process.env.PR_TITLE ?? "";
const files = (await gh.all<{ filename: string }>(`/pulls/${pr}/files`)).map((f) => f.filename);
const body = (await gh.call<{ body: string | null }>("GET", `/pulls/${pr}`)).body;

const b = checkBranch(branch);
const t = checkTitle(title);
const tests = checkTestsIncluded(t.type, files);
const rows = [
  [
    "Branch name",
    b.ok ? `✅ ${branch} (${b.kind === "agent" ? `agent: ${b.agent}` : b.kind})` : `❌ ${b.error}`,
  ],
  ["PR title", t.ok ? `✅ ${t.type}` : `❌ ${t.error}`],
  ["Tests included", tests.ok ? `✅ ${tests.message}` : `❌ ${tests.message}`],
];
const summary = `## Conventions\n\n| Check | Result |\n|---|---|\n${rows.map((r) => `| ${r[0]} | ${r[1]} |`).join("\n")}\n`;
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);

const labels = authorLabels(b);
if (labels.length && process.env.PR_FROM_FORK !== "true") {
  await gh.call("POST", `/issues/${pr}/labels`, { labels });
  for (const n of closingRefs(body)) {
    const issue = await gh.call<Issue>("GET", `/issues/${n}`).catch(() => null);
    if (!issue || issue.state !== "open" || issue.pull_request) continue;
    for (const l of issue.labels.filter(
      (x) => x.name.startsWith("status:") && x.name !== "status:review",
    )) {
      await gh.call("DELETE", `/issues/${n}/labels/${encodeURIComponent(l.name)}`);
    }
    await gh.call("POST", `/issues/${n}/labels`, { labels: ["status:review"] });
  }
}
if (!b.ok || !t.ok || !tests.ok) process.exit(1);
