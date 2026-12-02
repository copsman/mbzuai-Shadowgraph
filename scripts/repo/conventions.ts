/**
 * Repository conventions checked on every pull request (.github/workflows/conventions.yml).
 *
 * Branch names tell people who created a branch:
 *   AI coding agents  <agent>/<type>/<topic>        claude/feat/link-analysis-workspace
 *   people            <type>/<topic>                 feat/arabic-ui
 *                     <github-user>/<type>/<topic>   majed/fix/login-redirect
 * PR titles are Conventional Commits; feat/fix PRs that change code must change tests too.
 */
export const AGENTS = ["claude", "codex", "copilot", "cursor", "gemini", "devin"] as const;
export const BRANCH_TYPES = [
  "feat",
  "fix",
  "docs",
  "chore",
  "refactor",
  "test",
  "eval",
  "ci",
  "perf",
  "release",
] as const;
export const TITLE_TYPES = [...BRANCH_TYPES, "style", "build", "revert"] as const;
const BOTS = ["dependabot", "renovate"];

const TOPIC = "[a-z0-9]+(?:[.-][a-z0-9]+)*";
const TYPE = `(${BRANCH_TYPES.join("|")})`;
const AGENT_RE = new RegExp(`^(${AGENTS.join("|")})/${TYPE}/(${TOPIC})$`);
const HUMAN_RE = new RegExp(`^(?:([a-z0-9][a-z0-9-]*)/)?${TYPE}/(${TOPIC})$`);

export type BranchCheck =
  | { ok: true; kind: "agent"; agent: string; type: string; topic: string }
  | { ok: true; kind: "human"; user?: string; type: string; topic: string }
  | { ok: true; kind: "bot"; bot: string }
  | { ok: false; error: string };

export function checkBranch(name: string): BranchCheck {
  const bot = BOTS.find((b) => name.startsWith(`${b}/`));
  if (bot) return { ok: true, kind: "bot", bot };
  const a = AGENT_RE.exec(name);
  if (a) return { ok: true, kind: "agent", agent: a[1]!, type: a[2]!, topic: a[3]! };
  const first = name.split("/")[0] ?? "";
  if ((AGENTS as readonly string[]).includes(first)) {
    return {
      ok: false,
      error: `"${name}" starts with the agent name "${first}" but is not <agent>/<type>/<topic>. Use e.g. ${first}/feat/short-topic (types: ${BRANCH_TYPES.join(", ")}).`,
    };
  }
  const h = HUMAN_RE.exec(name);
  if (h) return { ok: true, kind: "human", user: h[1], type: h[2]!, topic: h[3]! };
  return {
    ok: false,
    error: `"${name}" does not follow the branch rule. Agents: <agent>/<type>/<topic> (agent ∈ ${AGENTS.join(", ")}); people: <type>/<topic> or <github-user>/<type>/<topic>; type ∈ ${BRANCH_TYPES.join(", ")}; topic in kebab-case.`,
  };
}

/** Labels that make the author of a PR visible on the board. */
export function authorLabels(check: BranchCheck): string[] {
  if (!check.ok) return [];
  if (check.kind === "agent") return ["author:agent", `agent:${check.agent}`];
  if (check.kind === "bot") return ["author:bot"];
  return ["author:human"];
}

const TITLE_RE = new RegExp(`^(${TITLE_TYPES.join("|")})(\\([a-z0-9-]+\\))?!?: \\S.{2,}$`);

export function checkTitle(title: string): { ok: boolean; type?: string; error?: string } {
  const m = TITLE_RE.exec(title.trim());
  if (m) return { ok: true, type: m[1] };
  return {
    ok: false,
    error: `PR title "${title}" is not a Conventional Commit: <type>(<scope>)?: <summary>, type ∈ ${TITLE_TYPES.join(", ")}.`,
  };
}

const CODE_RE = /\.(ts|tsx|js|mjs|cjs|sql)$/;
const SOURCE_DIRS = [/^apps\/[^/]+\/src\//, /^packages\/[^/]+\/(src|migrations)\//, /^scripts\//];
export const isTestFile = (f: string) =>
  /\.(test|spec)\.(ts|tsx)$/.test(f) || /(^|\/)(test|tests)\//.test(f);
export const isSourceFile = (f: string) =>
  CODE_RE.test(f) && !isTestFile(f) && SOURCE_DIRS.some((r) => r.test(f));

/**
 * feat/fix pull requests that change source code must add or change tests (backend: Vitest unit/integration,
 * frontend: component tests or Playwright e2e). There is deliberately no opt-out label.
 */
export function checkTestsIncluded(
  titleType: string | undefined,
  files: string[],
): { required: boolean; ok: boolean; source: string[]; tests: string[]; message: string } {
  const source = files.filter(isSourceFile);
  const tests = files.filter(isTestFile);
  const required = (titleType === "feat" || titleType === "fix") && source.length > 0;
  const ok = !required || tests.length > 0;
  const message = !required
    ? "No test change required for this PR type or diff."
    : ok
      ? `${tests.length} test file(s) changed alongside ${source.length} source file(s).`
      : `This ${titleType} PR changes ${source.length} source file(s) but no test files. Add unit/integration tests (packages/*/test, apps/*/test) and, for UI changes, component or e2e tests (apps/web/test, tests/e2e).`;
  return { required, ok, source, tests, message };
}

/** Issue numbers a PR body closes ("Closes #12", "fixes #3, resolves #4"). */
export function closingRefs(body: string | null | undefined): number[] {
  const out = new Set<number>();
  for (const m of (body ?? "").matchAll(
    /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)/gi,
  )) {
    out.add(Number(m[1]));
  }
  return [...out].sort((a, b) => a - b);
}
