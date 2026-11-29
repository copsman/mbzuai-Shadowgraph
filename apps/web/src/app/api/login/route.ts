import { NextResponse } from "next/server";
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  checkCredentials,
  createSession,
} from "@/lib/session";
import { rateLimit } from "@/lib/server";

export async function POST(req: Request) {
  const form = await req.formData();
  const user = String(form.get("user") ?? "");
  const password = String(form.get("password") ?? "");
  const next = String(form.get("next") ?? "/");
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/";
  const url = new URL(req.url);
  if (!rateLimit(`login:${req.headers.get("x-forwarded-for") ?? "local"}`, 10))
    return NextResponse.redirect(new URL(`/login?error=rate`, url), 303);
  if (!checkCredentials(user, password))
    return NextResponse.redirect(
      new URL(`/login?error=1&next=${encodeURIComponent(safeNext)}`, url),
      303,
    );
  const res = NextResponse.redirect(new URL(safeNext, url), 303);
  res.cookies.set(SESSION_COOKIE, await createSession(user), {
    httpOnly: true,
    secure: url.protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return res;
}
