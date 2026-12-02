import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  AGENTS,
  BRANCH_TYPES,
  authorLabels,
  checkBranch,
  checkTestsIncluded,
  checkTitle,
  closingRefs,
  isSourceFile,
  isTestFile,
} from "./conventions";

describe("checkBranch", () => {
  it.each([
    ["claude/feat/link-analysis-workspace", "agent", "claude"],
    ["codex/fix/session-chain", "agent", "codex"],
    ["claude/release/v1.1.0", "agent", "claude"],
    ["feat/arabic-ui", "human", undefined],
    ["majed/fix/login-redirect", "human", undefined],
    ["dependabot/npm_and_yarn/next-15.5.30", "bot", undefined],
  ])("accepts %s as %s", (name, kind, agent) => {
    const r = checkBranch(name);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.kind).toBe(kind);
    if (r.ok && r.kind === "agent") expect(r.agent).toBe(agent);
  });

  it.each([
    "claude/sleepy-shannon-u9hevb", // random session name: agents must use <agent>/<type>/<topic>
    "claude/link-analysis",
    "claude/feature/x", // unknown type
    "feat/Upper-Case",
    "my_branch",
    "main",
    "feat/",
  ])("rejects %s", (name) => {
    const r = checkBranch(name);
    expect(r.ok).toBe(false);
  });

  it("explains the agent rule when an agent prefix is malformed", () => {
    const r = checkBranch("claude/sleepy-shannon-u9hevb");
    expect(!r.ok && r.error).toMatch(/claude\/feat\/short-topic/);
  });

  it("every agent/type/topic combination is accepted and labelled as agent work (property)", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...AGENTS),
        fc.constantFrom(...BRANCH_TYPES),
        fc.array(fc.stringMatching(/^[a-z0-9]{1,8}$/), { minLength: 1, maxLength: 4 }),
        (agent, type, words) => {
          const r = checkBranch(`${agent}/${type}/${words.join("-")}`);
          expect(authorLabels(r)).toEqual(["author:agent", `agent:${agent}`]);
        },
      ),
    );
  });

  it("labels humans and bots", () => {
    expect(authorLabels(checkBranch("feat/x"))).toEqual(["author:human"]);
    expect(authorLabels(checkBranch("renovate/all"))).toEqual(["author:bot"]);
    expect(authorLabels(checkBranch("bad name"))).toEqual([]);
  });
});

describe("checkTitle", () => {
  it.each([
    "feat(web): command palette",
    "fix: login redirect",
    "eval!: new benchmark",
    "docs(agents): handover",
  ])("accepts %s", (t) => expect(checkTitle(t).ok).toBe(true));
  it.each(["Add stuff", "feature: x", "feat:missing space", "feat(Web): x", "fix: a"])(
    "rejects %s",
    (t) => expect(checkTitle(t).ok).toBe(false),
  );
  it("returns the type", () => expect(checkTitle("perf(db): index").type).toBe("perf"));
});

describe("checkTestsIncluded", () => {
  const src = "packages/core/src/scenarios/leak.ts";
  it("classifies files", () => {
    expect(isSourceFile(src)).toBe(true);
    expect(isSourceFile("apps/web/src/app/page.tsx")).toBe(true);
    expect(isSourceFile("packages/db/migrations/004_cases.sql")).toBe(true);
    expect(isSourceFile("docs/README.md")).toBe(false);
    expect(isSourceFile("packages/core/test/leak.test.ts")).toBe(false);
    expect(isTestFile("tests/e2e/leak.spec.ts")).toBe(true);
    expect(isTestFile("apps/web/test/Graph.test.tsx")).toBe(true);
    expect(isTestFile("scripts/repo/board.test.ts")).toBe(true);
  });
  it("fails a feat PR that changes code without tests", () => {
    const r = checkTestsIncluded("feat", [src, "README.md"]);
    expect(r).toMatchObject({ required: true, ok: false });
    expect(r.message).toMatch(/no test files/);
  });
  it("passes when a backend or frontend test changes too", () => {
    expect(checkTestsIncluded("feat", [src, "packages/core/test/leak.test.ts"]).ok).toBe(true);
    expect(
      checkTestsIncluded("fix", ["apps/web/src/app/page.tsx", "tests/e2e/search.spec.ts"]).ok,
    ).toBe(true);
  });
  it("does not require tests for docs/chore or docs-only diffs", () => {
    expect(checkTestsIncluded("docs", [src]).required).toBe(false);
    expect(checkTestsIncluded("feat", ["docs/a.md", "AGENTS.md"]).required).toBe(false);
    expect(checkTestsIncluded(undefined, [src]).required).toBe(false);
  });
});

describe("closingRefs", () => {
  it("finds closing keywords", () => {
    expect(closingRefs("Closes #12, fixes #3\nResolves: #40 and refs #7")).toEqual([3, 12, 40]);
    expect(closingRefs(null)).toEqual([]);
    expect(closingRefs("closed #5 close #5")).toEqual([5]);
  });
});
