import { NextResponse } from "next/server";
import { z } from "zod";
import { createCase } from "@sg/db";
import { db, rateLimit, requestContext } from "@/lib/server";
import { withErrors } from "@/lib/withErrors";

export const dynamic = "force-dynamic";

const Body = z.object({
  scenario: z.enum(["leak", "author", "footprint", "tampering"]),
  title: z.string().trim().min(1).max(200),
  inputs: z.record(z.string(), z.json()).default({}),
  results: z.record(z.string(), z.json()).default({}),
  summary: z.string().max(4000).nullish(),
  notes: z.string().max(4000).nullish(),
});

/** Save an investigation as a case (US-24). */
export const POST = withErrors(async (req: Request) => {
  const { log, user } = await requestContext();
  const raw = await req.text();
  if (raw.length > 300_000) return NextResponse.json({ error: "case too large" }, { status: 413 });
  const parsed = Body.safeParse(
    (() => {
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    })(),
  );
  if (!parsed.success) return NextResponse.json({ error: "invalid case" }, { status: 400 });
  if (!rateLimit(`cases:${user ?? "anon"}`, 30))
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
  const id = await createCase(db(), {
    ...parsed.data,
    summary: parsed.data.summary ?? null,
    notes: parsed.data.notes ?? null,
    created_by: user,
  });
  log.info({ id, scenario: parsed.data.scenario }, "case saved");
  return NextResponse.json({ id }, { status: 201 });
});
