import { NextResponse } from "next/server";
import { z } from "zod";
import { saveIdentityFeedback } from "@sg/db";
import { db, rateLimit, requestContext } from "@/lib/server";
import { withErrors } from "@/lib/withErrors";

export const dynamic = "force-dynamic";
const Body = z.object({
  a: z.string().trim().min(1).max(200),
  b: z.string().trim().min(1).max(200),
  verdict: z.enum(["same", "different"]),
  note: z.string().trim().max(500).optional(),
});

/** An analyst's verdict on an uncertain merge (US-19); applied by the next `sg identities` run. */
export const POST = withErrors(async (req: Request) => {
  const { log, user } = await requestContext();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || parsed.data.a === parsed.data.b)
    return NextResponse.json({ error: "invalid verdict" }, { status: 400 });
  if (!rateLimit(`feedback:${user ?? "anon"}`, 120))
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
  const id = await saveIdentityFeedback(db(), { ...parsed.data, user_ref: user });
  log.info({ id, verdict: parsed.data.verdict }, "identity feedback");
  return NextResponse.json({ id });
});
