/**
 * Local guard run by the pre-push hook (.githooks/pre-push), for people and AI agents alike:
 * the branch name must follow the convention, and a feat/fix branch that changes source files must change tests.
 * Mirrors the CI Conventions check so problems show up before anything is pushed.
 */
import { execFileSync } from "node:child_process";
import { checkBranch, checkTestsIncluded } from "./conventions";

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
const branch = git("rev-parse", "--abbrev-ref", "HEAD");
if (branch === "HEAD" || branch === "main") process.exit(0); // detached or main: CI and branch protection decide

const b = checkBranch(branch);
if (!b.ok) {
  console.error(`✖ ${b.error}`);
  process.exit(1);
}
let base = "";
try {
  base = git("merge-base", "HEAD", "origin/main");
} catch {
  console.log("check-local: origin/main not found; skipping the tests-included check");
  process.exit(0);
}
const files = git("diff", "--name-only", `${base}...HEAD`).split("\n").filter(Boolean);
const type = b.kind === "bot" ? undefined : b.type;
const t = checkTestsIncluded(type, files);
if (!t.ok) {
  console.error(`✖ ${t.message}`);
  process.exit(1);
}
console.log(`✔ branch ${branch} (${b.kind}); ${t.message}`);
