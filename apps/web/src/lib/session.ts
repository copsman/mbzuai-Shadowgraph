/**
 * Minimal signed-cookie session (HMAC-SHA256 via Web Crypto; works in middleware and route handlers).
 * Login is on unless AUTH_MODE=none: a missing, empty or misspelt AUTH_MODE means password mode (fail closed).
 * Password mode: users come from AUTH_USERS ("user:password,user2:password2"), never from the repo, and sessions
 * are signed with AUTH_SECRET (at least 32 characters).
 * AUTH_MODE=none: local use only; every request is allowed.
 */
export const SESSION_COOKIE = "sg_session";
const TTL_SECONDS = 8 * 60 * 60;

type Env = Record<string, string | undefined>;
export type AuthMode = "password" | "none";

function userEntries(env: Env): string[] {
  return (env.AUTH_USERS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** The login mode for an environment, with what is wrong in its configuration (pure; see authMode). */
export function authConfig(env: Env = process.env): { mode: AuthMode; warnings: string[] } {
  const raw = env.AUTH_MODE?.trim() ?? "";
  if (raw === "none") return { mode: "none", warnings: [] };
  const warnings: string[] = [];
  if (raw && raw !== "password")
    warnings.push(
      `AUTH_MODE="${raw}" is neither "password" nor "none"; login stays on (password mode). Only AUTH_MODE=none turns it off.`,
    );
  if (!userEntries(env).some((e) => e.indexOf(":") > 0))
    warnings.push(
      `Login is on (AUTH_MODE=${raw || "unset"}) but AUTH_USERS has no "user:password" entry, so nobody can sign in. Set AUTH_USERS, or AUTH_MODE=none for local use only.`,
    );
  if ((env.AUTH_SECRET ?? "").length < 32)
    warnings.push(
      "Login is on but AUTH_SECRET is shorter than 32 characters, so no session can be signed. Set AUTH_SECRET.",
    );
  return { mode: "password", warnings };
}

const warned = new Set<string>();

/** The login mode (password unless AUTH_MODE=none). Each configuration problem is logged once per server. */
export function authMode(env: Env = process.env): AuthMode {
  const { mode, warnings } = authConfig(env);
  for (const w of warnings)
    if (!warned.has(w)) {
      warned.add(w);
      console.warn(`[auth] ${w}`);
    }
  return mode;
}

function secret(): string {
  const s = process.env.AUTH_SECRET ?? "";
  if (authMode() === "password" && s.length < 32)
    throw new Error("AUTH_SECRET must be at least 32 characters");
  return s || "local-development-secret-not-for-production";
}

const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

export async function createSession(user: string, now = Date.now()): Promise<string> {
  const payload = b64url(
    enc.encode(JSON.stringify({ u: user, exp: Math.floor(now / 1000) + TTL_SECONDS })),
  );
  return `${payload}.${await hmac(payload)}`;
}

/** Returns the user name for a valid, unexpired token, otherwise null (constant-time compare). */
export async function verifySession(
  token: string | undefined,
  now = Date.now(),
): Promise<string | null> {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = await hmac(payload!);
  if (!sig || sig.length !== expected.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff !== 0) return null;
  try {
    const json = JSON.parse(atob(payload!.replace(/-/g, "+").replace(/_/g, "/"))) as {
      u: string;
      exp: number;
    };
    return json.exp > Math.floor(now / 1000) ? json.u : null;
  } catch {
    return null;
  }
}

function timingSafeEqualStr(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++)
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export function checkCredentials(user: string, password: string): boolean {
  return userEntries(process.env).some((e) => {
    const i = e.indexOf(":");
    return i > 0 && e.slice(0, i) === user && timingSafeEqualStr(e.slice(i + 1), password);
  });
}

export const SESSION_TTL_SECONDS = TTL_SECONDS;
