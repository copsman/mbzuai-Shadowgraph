/**
 * Simulated-user benchmark (agent personas; NOT human data and never merged with the user study).
 * Reads eval/data/simulated/roundN/SN.jsonl (tool-call logs with task start/end marks) and reports, per round
 * and condition, tool actions per task, wall time and answer correctness (same scoring as the human study).
 * round1 = before the "same work session" fix that the personas surfaced; round2 = fresh personas after it.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { STUDY_TASKS, percentile, scoreAnswer } from "@sg/core";
import { ROOT, writeMarkdown, writeResult } from "./lib";

interface LogLine {
  t: string;
  tool: string;
  event?: string;
  task?: string;
  answer?: string | null;
}
interface Row {
  round: string;
  persona: string;
  task: string;
  condition: string;
  actions: number;
  seconds: number;
  f1: number;
  correct: boolean;
}

const base = path.join(ROOT, "eval/data/simulated");
if (!existsSync(base)) process.exit(0);
const rounds = readdirSync(base)
  .filter((d) => /^round\d+$/.test(d))
  // feature rounds (own tasks.json, v1.2+) are scored by eval-simulated-features.ts
  .filter((d) => !existsSync(path.join(base, d, "tasks.json")))
  .sort();
const gold = new Map(STUDY_TASKS.map((t) => [t.id, t]));
const rows: Row[] = [];

for (const round of rounds) {
  const dir = path.join(base, round);
  for (const f of readdirSync(dir)
    .filter((x) => /^S\d+\.jsonl$/.test(x))
    .sort()) {
    const lines = readFileSync(path.join(dir, f), "utf8")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as LogLine);
    let current: { task: string; start: number; actions: number; tools: Set<string> } | null = null;
    for (const l of lines) {
      if (l.tool === "mark" && l.event === "start") {
        current = { task: l.task!, start: Date.parse(l.t), actions: 0, tools: new Set() };
      } else if (l.tool === "mark" && l.event === "end" && current) {
        const s = scoreAnswer(l.answer ?? "", gold.get(current.task)!.gold);
        rows.push({
          round,
          persona: f.replace(".jsonl", ""),
          task: current.task,
          condition: current.tools.has("browser") ? "shadowgraph" : "spreadsheet",
          actions: current.actions,
          seconds: (Date.parse(l.t) - current.start) / 1000,
          f1: s.f1,
          correct: s.correct,
        });
        current = null;
      } else if (current) {
        current.actions++;
        current.tools.add(l.tool);
      }
    }
  }
}

const by = (condition: string, round: string) => {
  const r = rows.filter((x) => x.condition === condition && x.round === round);
  return {
    tasks: r.length,
    median_actions: percentile(
      r.map((x) => x.actions),
      0.5,
    ),
    median_seconds: percentile(
      r.map((x) => x.seconds),
      0.5,
    ),
    fully_correct: r.filter((x) => x.correct).length / Math.max(1, r.length),
    mean_f1: r.reduce((a, x) => a + x.f1, 0) / Math.max(1, r.length),
  };
};
const summary = Object.fromEntries(
  rounds.map((r) => [
    r,
    {
      personas: new Set(rows.filter((x) => x.round === r).map((x) => x.persona)).size,
      shadowgraph: by("shadowgraph", r),
      spreadsheet: by("spreadsheet", r),
    },
  ]),
);
writeResult("simulated_users", {
  note: "Simulated agent personas (Claude), labeled as simulated; not human participants.",
  rounds: summary,
  per_task: rows,
});
const line = (k: string, v: ReturnType<typeof by>) =>
  `| ${k} | ${v.tasks} | ${v.median_actions} | ${v.median_seconds.toFixed(0)} | ${(v.fully_correct * 100).toFixed(0)}% | ${v.mean_f1.toFixed(2)} |`;
writeMarkdown(
  "simulated_users",
  `# Simulated-user benchmark (agent personas — not human data)\n\n| Round / condition | Tasks | Median actions | Median s | Fully correct | Mean F1 |\n|---|---|---|---|---|---|\n${rounds
    .flatMap((r) => [
      line(`${r} Shadowgraph`, summary[r]!.shadowgraph),
      line(`${r} Spreadsheet`, summary[r]!.spreadsheet),
    ])
    .join("\n")}\n\nround1: before the work-session fix; round2: fresh personas after it.\n`,
);
console.log(JSON.stringify(summary));
