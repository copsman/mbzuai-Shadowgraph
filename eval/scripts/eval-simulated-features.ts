/**
 * Simulated-user rounds on the v1.2 features (agent personas; NOT human data, never merged with the user study).
 * Each feature round has eval/data/simulated/roundN/tasks.json, with answers written after the personas had
 * finished. An answer is correct when, for every gold group, it contains at least one of the group's strings
 * (case-insensitive). From the logged browser commands (the log records commands, not URLs) the script also
 * reports whether the persona reached the feature's page, pressed the feature's main action, and how many of its
 * actions failed (for example typing into a field the tool could not find).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { percentile } from "@sg/core";
import { correctAnswer } from "./benchLib";
import { ROOT, writeMarkdown, writeResult } from "./lib";

interface Task {
  id: string;
  feature: string;
  feature_path: string;
  gold: string[][];
}
interface LogLine {
  t: string;
  tool: string;
  cmd?: string;
  args?: string[];
  ok?: boolean;
  event?: string;
  task?: string;
  answer?: string | null;
}
interface Row {
  round: string;
  persona: string;
  task: string;
  feature: string;
  actions: number;
  failed_actions: number;
  seconds: number;
  correct: boolean;
  reached_feature_page: boolean;
  used_feature_action: boolean;
  answer: string;
}

/** Links that lead to each feature's page. */
const ENTRY: Record<string, RegExp> = {
  L1: /^trace a leaked document$/i,
  W1: /^who wrote this\??$/i,
  P1: /^(link analysis|open in link analysis)$/i,
  Q1: /^(ask a question|type a question in plain english)/i,
};
/** The main action of each feature; pressing it means the persona really used the feature. */
const ACTION: Record<string, RegExp> = {
  L1: /^trace the leak$/i,
  W1: /^find likely authors$/i,
  P1: /^find path$/i,
  Q1: /^ask$|\?$/i, // the Ask button or an example question
};

const base = path.join(ROOT, "eval/data/simulated");
const rounds = existsSync(base)
  ? readdirSync(base)
      .filter((d) => existsSync(path.join(base, d, "tasks.json")))
      .sort()
  : [];
const rows: Row[] = [];
for (const round of rounds) {
  const dir = path.join(base, round);
  const spec = JSON.parse(readFileSync(path.join(dir, "tasks.json"), "utf8")) as { tasks: Task[] };
  const tasks = new Map(spec.tasks.map((t) => [t.id, t]));
  for (const f of readdirSync(dir)
    .filter((x) => /^S\d+\.jsonl$/.test(x))
    .sort()) {
    const lines = readFileSync(path.join(dir, f), "utf8")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as LogLine);
    let cur: {
      task: Task;
      start: number;
      actions: number;
      failed: number;
      reached: boolean;
      used: boolean;
    } | null = null;
    for (const l of lines) {
      if (l.tool === "mark" && l.event === "start") {
        cur = {
          task: tasks.get(l.task!)!,
          start: Date.parse(l.t),
          actions: 0,
          failed: 0,
          reached: false,
          used: false,
        };
      } else if (l.tool === "mark" && l.event === "end" && cur) {
        rows.push({
          round,
          persona: f.replace(".jsonl", ""),
          task: cur.task.id,
          feature: cur.task.feature,
          actions: cur.actions,
          failed_actions: cur.failed,
          seconds: Math.round((Date.parse(l.t) - cur.start) / 1000),
          correct: correctAnswer(l.answer ?? "", cur.task.gold),
          reached_feature_page: cur.reached,
          used_feature_action: cur.used,
          answer: l.answer ?? "",
        });
        cur = null;
      } else if (cur && l.tool === "browser" && l.cmd !== "start" && l.cmd !== "stop") {
        cur.actions++;
        if (l.ok === false) {
          cur.failed++;
          continue;
        }
        const text = (l.args ?? []).join(" ").trim();
        if (l.cmd === "open" && text.startsWith(cur.task.feature_path)) cur.reached = true;
        if (l.cmd === "click" && ENTRY[cur.task.id]!.test(text)) cur.reached = true;
        if (l.cmd === "click" && cur.reached && ACTION[cur.task.id]!.test(text)) cur.used = true;
      }
    }
  }
}

const byTask = [...new Set(rows.map((r) => `${r.round}|${r.task}`))].map((k) => {
  const [round, task] = k.split("|") as [string, string];
  const r = rows.filter((x) => x.round === round && x.task === task);
  return {
    round,
    task,
    feature: r[0]!.feature,
    personas: r.length,
    correct: r.filter((x) => x.correct).length,
    reached_feature_page: r.filter((x) => x.reached_feature_page).length,
    used_feature_action: r.filter((x) => x.used_feature_action).length,
    failed_actions: r.reduce((n, x) => n + x.failed_actions, 0),
    median_actions: percentile(
      r.map((x) => x.actions),
      0.5,
    ),
    median_seconds: percentile(
      r.map((x) => x.seconds),
      0.5,
    ),
  };
});
writeResult("simulated_users_v12", {
  label: "SIMULATED (agent personas), not human data",
  byTask,
  rows,
});
writeMarkdown(
  "simulated_users_v12",
  `# Simulated users on the v1.2 features (agent personas: not human data)

Three agent personas per round, each with its own browser, no access to code or answers, four tasks in a
Latin-square order. Answers were written down after each run. "Used the feature" means the persona pressed the
feature's main action; "failed actions" are commands the page did not accept (e.g. typing into a field the persona
could not find).

| Round | Task | Feature | Correct | Reached the page | Used the feature | Failed actions | Median actions | Median s |
|---|---|---|---|---|---|---|---|---|
${byTask.map((t) => `| ${t.round} | ${t.task} | ${t.feature} | ${t.correct}/${t.personas} | ${t.reached_feature_page}/${t.personas} | ${t.used_feature_action}/${t.personas} | ${t.failed_actions} | ${t.median_actions} | ${t.median_seconds} |`).join("\n")}

Usability findings and fixes: docs/evaluation.md ("Simulated users").
`,
);
console.log(
  byTask
    .map(
      (t) =>
        `${t.round} ${t.task}: ${t.correct}/${t.personas} correct, reached ${t.reached_feature_page}, used ${t.used_feature_action}, failed actions ${t.failed_actions}`,
    )
    .join("\n"),
);
