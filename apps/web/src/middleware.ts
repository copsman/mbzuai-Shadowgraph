import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, authMode, verifySession } from "./lib/session";

const PUBLIC = [/^\/login/, /^\/api\/login/, /^\/api\/health/, /^\/_next\//, /^\/favicon/];

/** Requires a valid session for every page and API route when AUTH_MODE=password (US-11). */
export async function middleware(req: NextRequest) {
  const requestId = crypto.randomUUID();
  const headers = new Headers(req.headers);
  headers.set("x-request-id", requestId);
  headers.delete("x-sg-user"); // never trust a client-supplied identity
  if (authMode() === "password" && !PUBLIC.some((re) => re.test(req.nextUrl.pathname))) {
    const user = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
    if (!user) {
      if (req.nextUrl.pathname.startsWith("/api/"))
        return NextResponse.json({ error: "unauthorized" }, { status: 401 });
      const url = req.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("next", req.nextUrl.pathname + req.nextUrl.search);
      return NextResponse.redirect(url);
    }
    headers.set("x-sg-user", user);
  }
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("x-request-id", requestId);
  return res;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
