import { act } from "react";
import { describe, expect, it } from "vitest";

// Regression (Vercel build failure, PR #53/#54): Vercel builds with NODE_ENV=production and runs the tests before
// `next build`. Under "production" React loads its production bundle without `act`, and every component test
// failed with "React.act is not a function". vitest.config.ts forces test mode; CI also runs the tests with
// NODE_ENV=production to mirror Vercel.
describe("test environment", () => {
  it("always runs in test mode, whatever the build sets", () => {
    expect(process.env.NODE_ENV).toBe("test");
  });
  it("uses React's development build, which provides act()", () => {
    expect(typeof act).toBe("function");
  });
});
