/**
 * User study (real participants only): per condition, median task time, share fully correct, mean F1 and SUS.
 * Reads eval/data/study/events.json and sus.json (exported from the production database). Codes >= P90 are test
 * sessions and are excluded. Descriptive statistics only (n <= 5).
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { STUDY_TASKS, isGiveUp, percentile, scoreAnswer, sessionTiming } from "@sg/core";
import { ROOT, readJson, writeMarkdown, writeResult } from "./lib";

interface Ev {
  participant_code: string;
  condition: string;
  task_id: string;
  started_at: string;
  finished_at: string | null;
  answer: string | null;
}
interface Sus {
  participant_code: string;
  condition: string;
  score: number;
}
if (!existsSync(path.join(ROOT, "eval/data/study/events.json"))) {
  console.log("no study data yet (eval/data/study/events.json)");
  process.exit(0);
}
const real = (code: string) => /^P\d+$/.test(code) && Number(code.slice(1)) < 90;
const events = readJson<Ev[]>("eval/data/study/events.json").filter(
  (e) => real(e.participant_code) && e.finished_at,
);
const sus = readJson<Sus[]>("eval/data/study/sus.json").filter((s) => real(s.participant_code));
const gold = new Map(STUDY_TASKS.map((t) => [t.id, t]));
const rows = events.map((e) => {
  const s = scoreAnswer(e.answer ?? "", gold.get(e.task_id)!.gold);
  return {
    ...e,
    seconds: (Date.parse(e.finished_at!) - Date.parse(e.started_at)) / 1000,
    kind: gold.get(e.task_id)!.kind,
    ...s,
  };
});
const by = (c: string) => {
  const r = rows.filter((x) => x.condition === c);
  const s = sus.filter((x) => x.condition === c).map((x) => x.score);
  return {
    tasks: r.length,
    median_seconds: percentile(
      r.map((x) => x.seconds),
      0.5,
    ),
    fully_correct: r.filter((x) => x.correct).length / Math.max(1, r.length),
    mean_f1: r.reduce((a, x) => a + x.f1, 0) / Math.max(1, r.length),
    mean_sus: s.reduce((a, x) => a + x, 0) / Math.max(1, s.length),
    sus_n: s.length,
    // answers such as "I don't know": the participant gave up on the task
    gave_up: r.filter((x) => isGiveUp(x.answer)).length,
  };
};
const participants = [...new Set(rows.map((r) => r.participant_code))];
const detail = {
  participants: participants.length,
  shadowgraph: by("shadowgraph"),
  spreadsheet: by("spreadsheet"),
  // how the sessions actually ran, to compare with docs/user-study-protocol.md (about 25 min each)
  timing: sessionTiming(events),
  debrief_notes: existsSync(path.join(ROOT, "eval/data/study_notes.md")),
  per_task: rows,
};
writeResult("study", detail, { "study.participants": participants.length });
const secs = (x: number) => `${Math.round(x)} s`;
function timingText(t: ReturnType<typeof sessionTiming>, notes: boolean): string {
  const sp = t.give_up_seconds.spreadsheet;
  const sg = t.give_up_seconds.shadowgraph;
  return [
    `- Session length (first task start to last task end): ${t.session_minutes ? `${t.session_minutes.min.toFixed(1)}–${t.session_minutes.max.toFixed(1)} min` : "—"}; the protocol plans about 25 min, including 3 min of training before each tool's block and a SUS form after it.`,
    `- Pause between the two tool blocks: ${t.block_gap_seconds ? `${secs(t.block_gap_seconds.min)}–${secs(t.block_gap_seconds.max)}` : "—"}.`,
    `- Give-ups ("I don't know"): spreadsheet ${sp?.n ?? 0}${sp?.values.length ? ` after ${sp.values.map(secs).join(", ")}` : ""}; Shadowgraph ${sg?.n ?? 0}${sg?.values.length ? ` after ${sg.values.map(secs).join(", ")}` : ""}.`,
    notes
      ? "- Debrief notes: `eval/data/study_notes.md`."
      : "- No debrief notes were kept (the protocol's `eval/data/study_notes.md` does not exist).",
    "",
    "These are deviations from the written protocol. Short sessions and quick give-ups suggest the spreadsheet tasks were not attempted with full effort, so the comparison likely favours Shadowgraph and may include demand effects; treat it as descriptive.",
  ].join("\n");
}
const line = (k: string, v: ReturnType<typeof by>) =>
  `| ${k} | ${v.tasks} | ${v.median_seconds.toFixed(0)} | ${(v.fully_correct * 100).toFixed(0)}% | ${v.mean_f1.toFixed(2)} | ${v.mean_sus.toFixed(1)} |`;
writeMarkdown(
  "study",
  `# User study (n=${participants.length}, real participants)\n\n| Condition | Tasks | Median s | Fully correct | Mean F1 | Mean SUS |\n|---|---|---|---|---|---|\n${line("Shadowgraph", detail.shadowgraph)}\n${line("Spreadsheet", detail.spreadsheet)}\n\n## How the sessions ran\n\n${timingText(detail.timing, detail.debrief_notes)}\n`,
);
console.log(
  JSON.stringify({
    participants: participants.length,
    shadowgraph: detail.shadowgraph,
    spreadsheet: detail.spreadsheet,
  }),
);
