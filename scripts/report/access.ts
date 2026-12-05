/**
 * Credentials for the submission copy of the report (`--submission`), so that the examiner can connect a local
 * checkout to the hosted database and the live models. Pure: the caller passes the environment (from
 * `.data/secrets.env` and the process environment); nothing here reads files or prints a value.
 *
 * Least privilege: the copy carries the web app's role (`sg_app`: row-level security, no DDL), the read-only role,
 * the two model API keys and the two app logins. It never carries the session-signing key, the load token or the
 * database owner's password. The committed report carries none of them.
 */

/** Secrets the submission copy may contain. Every other secret must appear in no copy. */
export const SHARED_IN_SUBMISSION = [
  "GRADER_PASSWORD",
  "STUDY_PASSWORD",
  "SG_APP_PASSWORD",
  "SG_READONLY_PASSWORD",
  "OPENAI_API_KEY",
  "JEV_API_KEY",
] as const;

/** Environment names whose values are secret wherever they come from (in addition to every `.data/secrets.env` entry). */
export const PROCESS_SECRETS = ["OPENAI_API_KEY", "JEV_API_KEY"] as const;

export interface Access {
  validUntil: string;
  study: { user: string; password: string };
  env: { name: string; value: string }[];
}

/** Parses `NAME=value` lines (comments and blank lines ignored). */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of text.matchAll(/^([A-Z0-9_]+)=(.*)$/gm)) {
    const [, name, value] = m;
    if (name && value !== undefined) out[name] = value.trim();
  }
  return out;
}

/**
 * The secret values the PDF check must not find, by name. Values shorter than 6 characters are skipped (they
 * would match ordinary text). In the submission copy, the shared credentials are allowed; everything else stays
 * forbidden.
 */
export function secretsToGuard(env: Record<string, string>, submission: boolean): Record<string, string> {
  const shared = new Set<string>(SHARED_IN_SUBMISSION);
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(env))
    if (value.length >= 6 && !(submission && shared.has(name))) out[name] = value;
  return out;
}

/** A Supavisor (transaction pooler) URL: user `role.project-ref`, port 6543, password URL-encoded. */
export function poolerUrl(role: string, password: string, host: string, projectRef: string): string {
  return `postgresql://${role}.${projectRef}:${encodeURIComponent(password)}@${host}:6543/postgres`;
}

/** Builds the appendix data; throws with the missing names (never the values) when something is not set. */
export function submissionAccess(
  env: Record<string, string>,
  opts: { projectRef: string; validUntil: string; openaiModel: string; jevModel: string },
): Access {
  const need = ["SG_APP_PASSWORD", "SG_READONLY_PASSWORD", "STUDY_PASSWORD", "OPENAI_API_KEY", "JEV_API_KEY", "SUPABASE_POOLER_HOST"];
  const missing = need.filter((k) => !env[k]);
  if (missing.length)
    throw new Error(`the submission copy needs ${missing.join(", ")} (in .data/secrets.env or the environment)`);
  const host = env.SUPABASE_POOLER_HOST!;
  if (!/^[a-z0-9.-]+\.supabase\.(com|co)$/.test(host)) throw new Error("SUPABASE_POOLER_HOST must be a Supabase host name");
  return {
    validUntil: opts.validUntil,
    study: { user: env.STUDY_USER ?? "study", password: env.STUDY_PASSWORD! },
    env: [
      { name: "DATABASE_URL", value: poolerUrl("sg_app", env.SG_APP_PASSWORD!, host, opts.projectRef) },
      { name: "DATABASE_URL_READONLY", value: poolerUrl("sg_readonly", env.SG_READONLY_PASSWORD!, host, opts.projectRef) },
      { name: "OPENAI_API_KEY", value: env.OPENAI_API_KEY! },
      { name: "OPENAI_MODEL", value: opts.openaiModel },
      { name: "JEV_API_KEY", value: env.JEV_API_KEY! },
      { name: "JEV_MODEL", value: opts.jevModel },
      { name: "AI_CACHE_MODE", value: "auto" },
    ],
  };
}
