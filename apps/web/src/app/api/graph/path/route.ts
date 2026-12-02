import { NextResponse } from "next/server";
import { z } from "zod";
import { findPaths } from "@sg/db";
import { db, rateLimit, requestContext } from "@/lib/server";

export const dynamic = "force-dynamic";
const KEY = z.string().regex(/^(file|person|identity|software|device):\d+$/);
const Query = z.object({
  from: KEY,
  to: KEY,
  hops: z.coerce.number().int().min(1).max(6).default(4),
  generic: z.enum(["0", "1"]).default("0"),
});

/** "How are A and B connected?" — shortest evidence paths (US-15). */
export async function GET(req: Request) {
  const { log, user } = await requestContext();
  const parsed = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "invalid query" }, { status: 400 });
  if (!rateLimit(`path:${user ?? "anon"}`, 30))
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
  const t0 = Date.now();
  const r = await findPaths(db(), parsed.data.from, parsed.data.to, {
    maxHops: parsed.data.hops,
    includeGeneric: parsed.data.generic === "1",
  });
  log.info(
    {
      ...parsed.data,
      hops_found: r.hops,
      paths: r.paths.length,
      visited: r.visited,
      ms: Date.now() - t0,
    },
    "graph path",
  );
  return NextResponse.json(r);
}
