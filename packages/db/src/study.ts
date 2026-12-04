import { susScore } from "@sg/core";
import type { Queryable } from "./client";

/** A user-study event from a real participant (validated by the /api/study route). */
export type StudyEvent =
  | {
      type: "start";
      participant: string;
      condition: "shadowgraph" | "spreadsheet";
      set: "A" | "B";
      task: string;
    }
  | { type: "finish"; participant: string; task: string; answer: string }
  | {
      type: "sus";
      participant: string;
      condition: "shadowgraph" | "spreadsheet";
      answers: number[];
    };

/**
 * Records a study event; timestamps are taken by the database. Starting a task again restarts it, and a second
 * SUS questionnaire for the same condition replaces the first (its score is computed here with susScore).
 */
export async function recordStudyEvent(sql: Queryable, e: StudyEvent): Promise<void> {
  if (e.type === "start") {
    await sql`insert into study_events (participant_code, condition, task_set, task_id, started_at) values (${e.participant}, ${e.condition}, ${e.set}, ${e.task}, now())
      on conflict (participant_code, task_id) do update set started_at = excluded.started_at, finished_at = null, answer = null, condition = excluded.condition`;
  } else if (e.type === "finish") {
    await sql`update study_events set finished_at = now(), answer = ${e.answer} where participant_code = ${e.participant} and task_id = ${e.task}`;
  } else {
    await sql`insert into sus_responses (participant_code, condition, answers, score) values (${e.participant}, ${e.condition}, ${e.answers}, ${susScore(e.answers)})
      on conflict (participant_code, condition) do update set answers = excluded.answers, score = excluded.score`;
  }
}
