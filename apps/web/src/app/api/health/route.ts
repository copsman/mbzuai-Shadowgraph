import { NextResponse } from "next/server";
import { healthCounts } from "@sg/db";
import { db } from "@/lib/server";

/** Liveness/readiness: database reachable and which optional services are configured. */
export async function GET() {
  const t0 = Date.now();
  try {
    const r = await healthCounts(db());
    return NextResponse.json({
      status: "ok",
      db_ms: Date.now() - t0,
      files: r.files,
      migrations: r.migrations,
      services: {
        jev: !!process.env.JEV_API_KEY,
        openai: !!process.env.OPENAI_API_KEY,
        readonly_db: !!process.env.DATABASE_URL_READONLY,
      },
      version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
    });
  } catch (err) {
    return NextResponse.json(
      { status: "error", error: String((err as Error).message).slice(0, 200) },
      { status: 503 },
    );
  }
}
