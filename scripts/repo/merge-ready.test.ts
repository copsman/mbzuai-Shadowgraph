import { describe, expect, it } from "vitest";
import { mergeReadiness } from "./merge-ready";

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
