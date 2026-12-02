import { describe, expect, it } from "vitest";
import { mergeReadiness, pullProblems, readPrSignals } from "./merge-ready";

const ok = [
  { name: "test", status: "completed", conclusion: "success" },
  { name: "conventions", status: "completed", conclusion: "success" },
];
const vercel = (state: string, description = "") => ({ context: "Vercel", state, description });

describe("mergeReadiness", () => {
  it("is ready only when CI checks AND the Vercel deployment succeeded", () => {
    expect(mergeReadiness(ok, [vercel("success")])).toEqual({ ready: true, problems: [] });
  });
  it("blocks a PR whose Vercel deployment failed even though every check run is green (the PR #53 mistake)", () => {
    const r = mergeReadiness(
      [...ok, { name: "Vercel Preview Comments", status: "completed", conclusion: "success" }],
      [vercel("failure", "Deployment has failed")],
    );
    expect(r.ready).toBe(false);
    expect(r.problems).toEqual(['status "Vercel" is failure (Deployment has failed)']);
  });
  it("waits for running checks, pending deployments and required signals that have not reported", () => {
    const r = mergeReadiness(
      [{ name: "test", status: "in_progress", conclusion: null }],
      [vercel("pending")],
    );
    expect(r.problems).toEqual([
      'check "test" is in_progress',
      'status "Vercel" is pending',
      'required "conventions" has not reported yet',
    ]);
    expect(mergeReadiness(ok, []).problems).toEqual(['required "Vercel" has not reported yet']);
  });
  it("uses the newest status of each context and rejects failed checks", () => {
    expect(mergeReadiness(ok, [vercel("success"), vercel("failure")]).ready).toBe(true);
    expect(
      mergeReadiness(
        [...ok, { name: "board", status: "completed", conclusion: "failure" }],
        [vercel("success")],
      ).problems,
    ).toEqual(['check "board" failure']);
  });
});

describe("superseded runs", () => {
  const conventions = (conclusion: string | null, status = "completed") => ({
    name: "conventions",
    status,
    conclusion,
  });
  it("ignores a cancelled run when another run of the same check on the same commit was not cancelled (PR #64)", () => {
    const test = { name: "test", status: "completed", conclusion: "success" };
    expect(
      mergeReadiness([test, conventions("cancelled"), conventions("success")], [vercel("success")]),
    ).toEqual({
      ready: true,
      problems: [],
    });
  });
  it("still blocks a cancelled check with no other run, and any real failure", () => {
    const test = { name: "test", status: "completed", conclusion: "success" };
    expect(mergeReadiness([test, conventions("cancelled")], [vercel("success")]).problems).toEqual([
      'check "conventions" cancelled',
    ]);
    expect(
      mergeReadiness([test, conventions("cancelled"), conventions("failure")], [vercel("success")])
        .problems,
    ).toEqual(['check "conventions" failure']);
    expect(
      mergeReadiness(
        [test, conventions("cancelled"), conventions(null, "in_progress")],
        [vercel("success")],
      ).problems,
    ).toEqual(['check "conventions" is in_progress']);
  });
});

describe("the pull request itself", () => {
  const open = { state: "open", merged: false, mergeable: true, mergeable_state: "clean" };
  it("blocks a PR with a merge conflict even when every signal is green (the #71 miss)", () => {
    const dirty = { ...open, mergeable: false, mergeable_state: "dirty" };
    const r = mergeReadiness(ok, [vercel("success")], undefined, dirty);
    expect(r.ready).toBe(false);
    expect(r.problems).toEqual([
      "the branch has merge conflicts with its base: merge the base in and resolve them",
    ]);
  });
  it("waits while GitHub is still computing mergeability, and refuses a closed or merged PR", () => {
    expect(pullProblems({ ...open, mergeable: null, mergeable_state: "unknown" })).toEqual([
      "GitHub has not computed mergeability yet: run this again in a moment",
    ]);
    expect(pullProblems({ ...open, state: "closed", merged: true })).toEqual([
      "the PR is already merged",
    ]);
    expect(pullProblems({ ...open, state: "closed" })).toEqual(["the PR is closed"]);
  });
  it("accepts an open, conflict-free PR, including one that is only behind its base", () => {
    expect(pullProblems(open)).toEqual([]);
    expect(pullProblems({ ...open, mergeable_state: "behind" })).toEqual([]);
    expect(mergeReadiness(ok, [vercel("success")], undefined, open)).toEqual({
      ready: true,
      problems: [],
    });
  });
});

describe("readPrSignals", () => {
  // what `gh api … --jq '[expr]'` prints: JSON arrays (a bare `.head.sha` would print an unquoted string)
  const fakeGh = (args: string[]) => {
    const [, path, , jq] = args;
    expect(jq!.startsWith("[")).toBe(true);
    if (path!.endsWith("/pulls/55"))
      return '[{"sha":"abc1234def","state":"open","merged":false,"mergeable":false,"mergeable_state":"dirty"}]\n';
    if (path!.includes("/check-runs"))
      return '[[{"name":"test","status":"completed","conclusion":"success"}]]\n';
    return '[[{"context":"Vercel","state":"pending","description":"Building"}]]\n';
  };
  it("reads the head commit, check runs and commit statuses as JSON", () => {
    const r = readPrSignals("55", "o/r", fakeGh);
    expect(r.sha).toBe("abc1234def");
    expect(r.checks).toEqual([{ name: "test", status: "completed", conclusion: "success" }]);
    expect(r.statuses).toEqual([{ context: "Vercel", state: "pending", description: "Building" }]);
    expect(mergeReadiness(r.checks, r.statuses).ready).toBe(false);
    expect(r.pull).toEqual({
      state: "open",
      merged: false,
      mergeable: false,
      mergeable_state: "dirty",
    });
  });
});
