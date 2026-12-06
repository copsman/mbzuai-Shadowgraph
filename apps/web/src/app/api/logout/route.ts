import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/session";
import { withErrors } from "@/lib/withErrors";

export const POST = withErrors(async (req: Request) => {
  const res = NextResponse.redirect(new URL("/login", req.url), 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
});
