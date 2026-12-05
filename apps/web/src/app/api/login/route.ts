import { NextResponse } from "next/server";
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  checkCredentials,
  createSession,
} from "@/lib/session";
import { rateLimit } from "@/lib/server";
import { withErrors } from "@/lib/withErrors";

export const POST = withErrors(async (req: Request) => {
  const form = await req.formData();
  const user = String(form.get("user") ?? "");
  const password = String(form.get("password") ?? "");
  const next = String(form.get("next") ?? "/");
  const url = new URL(req.url);
  // Only same-origin paths: reject backslashes/control chars and anything that resolves off-site.
  let safeNext = "/";
  // eslint-disable-next-line no-control-regex -- rejecting control characters is the intent
  if (next.startsWith("/") && !/[\\\u0000-\u001f]/.test(next)) {
    const target = new URL(next, url);
    if (target.origin === url.origin) safeNext = target.pathname + target.search;
  }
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
});
