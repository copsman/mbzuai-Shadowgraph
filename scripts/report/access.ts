/**
 * Credentials for the submission copy of the report (`--submission`), so that the examiner can connect a local
 * checkout to the hosted database and the live models. Pure: the caller passes the environment (from
 * `.data/secrets.env` and the process environment); nothing here reads files or prints a value.
 *
 * Least privilege: the copy carries the web app's role (`sg_app`: reads everything, writes only the web app's own tables, no DDL), the read-only role,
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
  /** The database host is the project's dedicated pooler (`db.<ref>.supabase.co`), which Supabase serves over IPv6 only. */
  dedicated: boolean;
  /** The two database lines through the shared pooler (IPv4), for networks without IPv6; empty when not configured. */
  ipv4Env: { name: string; value: string }[];
}

/** Supabase's shared pooler (Supavisor), reachable over IPv4: `aws-<n>-<region>.pooler.supabase.com`. */
const SHARED_POOLER = /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/;
const dedicatedHost = (projectRef: string) => `db.${projectRef}.supabase.co`;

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

/**
 * The pooler's user name: the plain role on the project's dedicated pooler (`db.<ref>.supabase.co`), and
 * `role.<ref>` on the shared pooler, which serves many projects and finds the project by that suffix.
 */
export function poolerUser(role: string, host: string, projectRef: string): string {
  return host === dedicatedHost(projectRef) ? role : `${role}.${projectRef}`;
}

/** A transaction-pooler URL (port 6543) with the right user name for the host and the password URL-encoded. */
export function poolerUrl(role: string, password: string, host: string, projectRef: string): string {
  return `postgresql://${poolerUser(role, host, projectRef)}:${encodeURIComponent(password)}@${host}:6543/postgres`;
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
  const dedicated = host === dedicatedHost(opts.projectRef);
  if (!dedicated && !SHARED_POOLER.test(host))
    throw new Error(
      `SUPABASE_POOLER_HOST must be ${dedicatedHost(opts.projectRef)} or a Supabase shared pooler host (aws-<n>-<region>.pooler.supabase.com)`,
    );
  const shared = env.SUPABASE_SHARED_POOLER_HOST;
  if (shared && !SHARED_POOLER.test(shared))
    throw new Error("SUPABASE_SHARED_POOLER_HOST must be a Supabase shared pooler host (aws-<n>-<region>.pooler.supabase.com)");
  const dbLines = (h: string) => [
    { name: "DATABASE_URL", value: poolerUrl("sg_app", env.SG_APP_PASSWORD!, h, opts.projectRef) },
    { name: "DATABASE_URL_READONLY", value: poolerUrl("sg_readonly", env.SG_READONLY_PASSWORD!, h, opts.projectRef) },
  ];
  return {
    validUntil: opts.validUntil,
    study: { user: env.STUDY_USER ?? "study", password: env.STUDY_PASSWORD! },
    env: [
      ...dbLines(host),
      { name: "OPENAI_API_KEY", value: env.OPENAI_API_KEY! },
      { name: "OPENAI_MODEL", value: opts.openaiModel },
      { name: "JEV_API_KEY", value: env.JEV_API_KEY! },
      { name: "JEV_MODEL", value: opts.jevModel },
      { name: "AI_CACHE_MODE", value: "auto" },
    ],
    dedicated,
    ipv4Env: dedicated && shared ? dbLines(shared) : [],
  };
}
