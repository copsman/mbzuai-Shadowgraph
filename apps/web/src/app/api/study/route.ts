import { NextResponse } from "next/server";
import { z } from "zod";
import { susScore } from "@sg/core";
import { db, requestContext } from "@/lib/server";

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
export async function POST(req: Request) {
  const { log } = await requestContext();
  const parsed = Event.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid event" }, { status: 400 });
  const e = parsed.data;
  const sql = db();
  if (e.type === "start") {
    await sql`insert into study_events (participant_code, condition, task_set, task_id, started_at) values (${e.participant}, ${e.condition}, ${e.set}, ${e.task}, now())
      on conflict (participant_code, task_id) do update set started_at = excluded.started_at, finished_at = null, answer = null, condition = excluded.condition`;
  } else if (e.type === "finish") {
    await sql`update study_events set finished_at = now(), answer = ${e.answer} where participant_code = ${e.participant} and task_id = ${e.task}`;
  } else {
    await sql`insert into sus_responses (participant_code, condition, answers, score) values (${e.participant}, ${e.condition}, ${e.answers}, ${susScore(e.answers)})
      on conflict (participant_code, condition) do update set answers = excluded.answers, score = excluded.score`;
  }
  log.info({ study: e.type, participant: e.participant }, "study event");
  return NextResponse.json({ ok: true });
}
