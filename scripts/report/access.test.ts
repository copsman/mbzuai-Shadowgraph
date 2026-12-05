import { describe, expect, it } from "vitest";
import { parseEnv, poolerUrl, poolerUser, secretsToGuard, SHARED_IN_SUBMISSION, submissionAccess } from "./access";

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

  it("uses the plain role on the project's dedicated pooler and role.project on the shared pooler (regression)", () => {
    // the dedicated pooler (db.<ref>.supabase.co:6543) rejects "sg_app.<ref>": it serves one project only
    expect(poolerUser("sg_app", "db.ref.supabase.co", "ref")).toBe("sg_app");
    expect(poolerUser("sg_app", "aws-1-eu-central-1.pooler.supabase.com", "ref")).toBe("sg_app.ref");
    expect(poolerUser("sg_app", "db.other.supabase.co", "ref")).toBe("sg_app.ref");
    expect(poolerUrl("sg_readonly", "pw", "db.ref.supabase.co", "ref")).toBe("postgresql://sg_readonly:pw@db.ref.supabase.co:6543/postgres");
  });

  it("marks the dedicated pooler as IPv6-only and adds IPv4 lines through the shared pooler when configured", () => {
    const dedicated = { ...env, SUPABASE_POOLER_HOST: `db.${opts.projectRef}.supabase.co` };
    const a = submissionAccess(dedicated, opts);
    expect(a.dedicated).toBe(true);
    expect(a.ipv4Env).toEqual([]);
    expect(a.env[0]!.value).toBe(`postgresql://sg_app:${encodeURIComponent(env.SG_APP_PASSWORD)}@db.abcdefghijklmnop.supabase.co:6543/postgres`);
    const b = submissionAccess({ ...dedicated, SUPABASE_SHARED_POOLER_HOST: "aws-1-eu-central-1.pooler.supabase.com" }, opts);
    expect(b.ipv4Env.map((e) => e.name)).toEqual(["DATABASE_URL", "DATABASE_URL_READONLY"]);
    expect(b.ipv4Env[1]!.value).toBe("postgresql://sg_readonly.abcdefghijklmnop:ro-password-1@aws-1-eu-central-1.pooler.supabase.com:6543/postgres");
    // a shared primary host needs no fallback
    const c = submissionAccess({ ...env, SUPABASE_SHARED_POOLER_HOST: "aws-1-eu-central-1.pooler.supabase.com" }, opts);
    expect([c.dedicated, c.ipv4Env]).toEqual([false, []]);
  });

  it("rejects another project's database host and a fallback that is not a shared pooler", () => {
    expect(() => submissionAccess({ ...env, SUPABASE_POOLER_HOST: "db.other.supabase.co" }, opts)).toThrow("db.abcdefghijklmnop.supabase.co");
    expect(() => submissionAccess({ ...env, SUPABASE_SHARED_POOLER_HOST: "db.abcdefghijklmnop.supabase.co" }, opts)).toThrow(
      "SUPABASE_SHARED_POOLER_HOST",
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
    expect(() => submissionAccess({ ...env, SUPABASE_POOLER_HOST: "evil.example.com" }, opts)).toThrow("shared pooler host");
  });
});
