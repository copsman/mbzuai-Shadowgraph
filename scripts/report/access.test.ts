import { describe, expect, it } from "vitest";
import { parseEnv, poolerUrl, secretsToGuard, SHARED_IN_SUBMISSION, submissionAccess } from "./access";

// made-up values; real ones live only in .data/secrets.env and the environment
const env = {
  SG_APP_PASSWORD: "app-pw/with:odd@chars",
  SG_READONLY_PASSWORD: "ro-password-1",
  AUTH_SECRET: "hmac-key-123456",
  GRADER_PASSWORD: "grader-pw-1",
  STUDY_PASSWORD: "study-pw-1",
  LOAD_TOKEN: "load-token-123",
  OPENAI_API_KEY: "sk-test-123456",
  JEV_API_KEY: "jev-test-123456",
  SUPABASE_POOLER_HOST: "aws-9-eu-central-1.pooler.supabase.com",
};
const opts = { projectRef: "abcdefghijklmnop", validUntil: "5 January 2027", openaiModel: "gpt-x", jevModel: "jev-y" };

describe("submission credentials", () => {
  it("parses NAME=value lines and ignores comments", () => {
    expect(parseEnv("# note\nA_1=x y \n\nB=\nlower=no\n")).toEqual({ A_1: "x y", B: "" });
  });

  it("guards every secret in the committed copy", () => {
    expect(Object.keys(secretsToGuard(env, false)).sort()).toEqual(Object.keys(env).sort());
  });

  it("allows only the shared credentials in the submission copy; the signing key and load token stay forbidden", () => {
    const guarded = secretsToGuard(env, true);
    for (const k of SHARED_IN_SUBMISSION) expect(guarded).not.toHaveProperty(k);
    expect(guarded).toHaveProperty("AUTH_SECRET");
    expect(guarded).toHaveProperty("LOAD_TOKEN");
  });

  it("skips values too short to search for", () => {
    expect(secretsToGuard({ X: "abc" }, false)).toEqual({});
  });

  it("builds pooler URLs with the role.project user and an encoded password", () => {
    expect(poolerUrl("sg_app", "a/b:c@d", "h.pooler.supabase.com", "ref")).toBe(
      "postgresql://sg_app.ref:a%2Fb%3Ac%40d@h.pooler.supabase.com:6543/postgres",
    );
  });

  it("lists the environment for a local checkout: least-privilege roles, keys, models, live cache", () => {
    const a = submissionAccess(env, opts);
    expect(a.validUntil).toBe("5 January 2027");
    expect(a.study).toEqual({ user: "study", password: "study-pw-1" });
    expect(a.env.map((e) => e.name)).toEqual([
      "DATABASE_URL",
      "DATABASE_URL_READONLY",
      "OPENAI_API_KEY",
      "OPENAI_MODEL",
      "JEV_API_KEY",
      "JEV_MODEL",
      "AI_CACHE_MODE",
    ]);
    const text = JSON.stringify(a);
    expect(text).toContain("sg_app.abcdefghijklmnop:");
    expect(text).toContain("sg_readonly.abcdefghijklmnop:");
    expect(text).not.toContain(env.AUTH_SECRET);
    expect(text).not.toContain(env.LOAD_TOKEN);
    expect(text).not.toMatch(/postgres(ql)?:\/\/(postgres|shadowgraph)[.:]/); // never the owner role
  });

  it("names what is missing without printing any value", () => {
    const { JEV_API_KEY: _j, SUPABASE_POOLER_HOST: _h, ...rest } = env;
    expect(() => submissionAccess(rest, opts)).toThrow("JEV_API_KEY, SUPABASE_POOLER_HOST");
    try {
      submissionAccess(rest, opts);
    } catch (e) {
      expect(String(e)).not.toContain(env.OPENAI_API_KEY);
    }
  });

  it("rejects a pooler host that is not a Supabase host", () => {
    expect(() => submissionAccess({ ...env, SUPABASE_POOLER_HOST: "evil.example.com" }, opts)).toThrow("Supabase host");
  });
});
