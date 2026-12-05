import { NextResponse } from "next/server";
import { z } from "zod";
import { quickSearch } from "@sg/db";
import { db, requestContext } from "@/lib/server";
import { withErrors } from "@/lib/withErrors";

export const dynamic = "force-dynamic";

const Query = z.object({
  q: z.string().trim().max(100).default(""),
  limit: z.coerce.number().int().min(1).max(20).default(6),
});

/** Quick search for the ⌘K command palette: a few files and people (login required by the middleware). */
export const GET = withErrors(async (req: Request) => {
  const { log } = await requestContext();
  const parsed = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "bad query" }, { status: 400 });
  try {
    return NextResponse.json(await quickSearch(db(), parsed.data.q, parsed.data.limit));
  } catch (err) {
    log.error({ err }, "quick search failed");
    return NextResponse.json({ error: "search failed" }, { status: 500 });
  }
});
