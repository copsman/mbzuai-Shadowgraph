import { NextResponse } from "next/server";
import { z } from "zod";
import { recordStudyEvent } from "@sg/db";
import { db, requestContext } from "@/lib/server";
import { withErrors } from "@/lib/withErrors";

const Event = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("start"),
    participant: z.string().regex(/^P\d{1,2}$/),
    condition: z.enum(["shadowgraph", "spreadsheet"]),
    set: z.enum(["A", "B"]),
    task: z.string().regex(/^[AB]\d$/),
  }),
  z.object({
    type: z.literal("finish"),
    participant: z.string().regex(/^P\d{1,2}$/),
    task: z.string().regex(/^[AB]\d$/),
    answer: z.string().max(2000),
  }),
  z.object({
    type: z.literal("sus"),
    participant: z.string().regex(/^P\d{1,2}$/),
    condition: z.enum(["shadowgraph", "spreadsheet"]),
    answers: z.array(z.number().int().min(1).max(5)).length(10),
  }),
]);

/** Records user-study events from real participants (timestamps are taken on the server). */
export const POST = withErrors(async (req: Request) => {
  const { log } = await requestContext();
  const parsed = Event.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid event" }, { status: 400 });
  const e = parsed.data;
  await recordStudyEvent(db(), e);
  log.info({ study: e.type, participant: e.participant }, "study event");
  return NextResponse.json({ ok: true });
});
