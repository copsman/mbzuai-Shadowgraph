/**
 * Minimal signed-cookie session (HMAC-SHA256 via Web Crypto; works in middleware and route handlers).
 * AUTH_MODE=password: users come from AUTH_USERS ("user:password,user2:password2"), never from the repo.
 * AUTH_MODE=none: local development only; every request is allowed.
 */
export const SESSION_COOKIE = "sg_session";
const TTL_SECONDS = 8 * 60 * 60;

export function authMode(): "password" | "none" {
  return process.env.AUTH_MODE === "password" ? "password" : "none";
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
  const entries = (process.env.AUTH_USERS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return entries.some((e) => {
    const i = e.indexOf(":");
    return i > 0 && e.slice(0, i) === user && timingSafeEqualStr(e.slice(i + 1), password);
  });
}

export const SESSION_TTL_SECONDS = TTL_SECONDS;
