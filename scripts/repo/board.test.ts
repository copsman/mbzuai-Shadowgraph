import { describe, expect, it } from "vitest";
import { renderBoard, statusLabelFix, statusOf } from "./board";
import type { Issue, Milestone } from "./github";

const ms = (
  n: number,
  title: string,
  state: "open" | "closed",
  due: string,
  open = 0,
  closed = 0,
): Milestone => ({
  number: n,
  title,
  state,
  due_on: due,
  description: null,
  open_issues: open,
  closed_issues: closed,
});
const M2 = ms(3, "M2 v1.1", "open", "2026-12-03T23:59:00Z", 2, 1);
const M1 = ms(2, "M1 v1.0", "closed", "2026-11-29T23:59:00Z", 0, 11);
const issue = (
  n: number,
  title: string,
  labels: string[],
  state: "open" | "closed" = "open",
  m: Milestone | null = M2,
): Issue => ({
  number: n,
  title,
  state,
  labels: labels.map((name) => ({ name })),
  milestone: m,
  closed_at: state === "closed" ? "2026-12-01T00:00:00Z" : null,
  html_url: `https://github.com/o/r/issues/${n}`,
});

describe("statusOf / statusLabelFix", () => {
  it("closed issues are done whatever the label says", () => {
    const i = issue(1, "x", ["status:in-progress"], "closed");
    expect(statusOf(i)).toBe("done");
    expect(statusLabelFix(i)).toEqual({ add: "status:done", remove: ["status:in-progress"] });
  });
  it("open issues follow their label; untriaged ones show in backlog without relabelling", () => {
    expect(statusOf(issue(2, "x", ["status:review"]))).toBe("review");
    expect(statusOf(issue(3, "x", []))).toBe("backlog");
    expect(statusLabelFix(issue(3, "x", []))).toBeNull();
    expect(statusLabelFix(issue(4, "x", ["status:ready"]))).toBeNull();
  });
  it("collapses duplicate status labels to the one furthest along", () => {
    expect(statusLabelFix(issue(5, "x", ["status:in-progress", "status:ready"]))).toEqual({
      add: "status:in-progress",
      remove: ["status:ready"],
    });
    expect(statusOf(issue(6, "x", ["status:backlog", "status:review"]))).toBe("review");
  });
});

describe("renderBoard", () => {
  const issues = [
    issue(12, "US-12 Shell", ["type:requirement", "status:in-progress", "author:agent"]),
    issue(29, "Open redirect", ["type:bug", "status:done"], "closed", M1),
    issue(30, "Graph crash", ["type:bug", "status:ready"]),
    issue(47, "[human] Set up the board", ["type:task", "status:ready"]),
    issue(49, "📋 Roadmap & Kanban", ["board"]),
    { ...issue(50, "feat: PR", []), pull_request: {} },
  ];
  const md = renderBoard(issues, [M2, M1], new Date("2026-12-02T10:00:00Z"));

  it("lists milestones by due date with progress", () => {
    expect(md.indexOf("M1 v1.0")).toBeLessThan(md.indexOf("M2 v1.1"));
    expect(md).toContain("███░░░░░░░ 1/3");
    expect(md).toContain("2026-12-02 10:00 UTC");
  });
  it("puts work in kanban columns and excludes PRs, the board itself and closed milestones", () => {
    expect(md).toMatch(/In progress \(1\)\n\n- 📘 #12 US-12 Shell 🤖/);
    expect(md).toMatch(/Ready \(2\)/);
    expect(md).not.toContain("#50");
    expect(md).not.toMatch(/- .*#49/);
    expect(md).toMatch(/Done \(0\)/);
  });
  it("summarises bugs and human tasks", () => {
    expect(md).toContain("Open: 1 · fixed: 1");
    expect(md).toContain("#30 Graph crash");
    expect(md).toMatch(/Waiting on a person\n\n- 🧩 #47 Set up the board 👤/);
  });
});
