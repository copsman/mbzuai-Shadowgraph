import "server-only";
import { headers } from "next/headers";
import { getSql, logger } from "@sg/db";

export const db = () => getSql();

export async function requestContext() {
  const h = await headers();
  const requestId = h.get("x-request-id") ?? crypto.randomUUID();
  const user = h.get("x-sg-user");
  return { requestId, user, log: logger.child({ cid: requestId, user }) };
}

/** Simple fixed-window rate limiter (per server instance) for costly endpoints such as Ask. */
const windows = new Map<string, { start: number; n: number }>();
export function rateLimit(key: string, limit = 20, windowMs = 60_000): boolean {
  const now = Date.now();
  if (windows.size > 5000)
    for (const [k, v] of windows) if (now - v.start > windowMs) windows.delete(k);
  const w = windows.get(key);
  if (!w || now - w.start > windowMs) {
    windows.set(key, { start: now, n: 1 });
    return true;
  }
  w.n++;
  return w.n <= limit;
}

export function fmtDate(d: unknown): string {
  if (!d) return "—";
  const date = d instanceof Date ? d : new Date(String(d));
  return Number.isNaN(date.getTime()) ? "—" : date.toISOString().slice(0, 16).replace("T", " ");
}
