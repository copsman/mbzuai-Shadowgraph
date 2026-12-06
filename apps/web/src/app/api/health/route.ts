import { NextResponse } from "next/server";
import { healthCounts } from "@sg/db";
import { db, requestContext } from "@/lib/server";
import { withErrors } from "@/lib/withErrors";

/**
 * Liveness/readiness: database reachable and which optional services are configured. The route is public (no
 * login), so a database failure answers 503 with a generic body; the error itself (host, role, reason) goes to the
 * server log with the request id, which the body carries so the two can be matched.
 */
export const GET = withErrors(async (_req: Request) => {
  const t0 = Date.now();
  let counts: Awaited<ReturnType<typeof healthCounts>>;
  try {
    counts = await healthCounts(db());
  } catch (err) {
    const { requestId, log } = await requestContext();
    log.error({ err }, "health check: database unavailable");
    return NextResponse.json(
      { status: "error", error: "database unavailable", request_id: requestId },
      { status: 503 },
    );
  }
  return NextResponse.json({
    status: "ok",
    db_ms: Date.now() - t0,
    files: counts.files,
    migrations: counts.migrations,
    services: {
      jev: !!process.env.JEV_API_KEY,
      openai: !!process.env.OPENAI_API_KEY,
      readonly_db: !!process.env.DATABASE_URL_READONLY,
    },
    version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
  });
});
