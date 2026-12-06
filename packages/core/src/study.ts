/**
 * User-study task cards (docs/user-study-protocol.md). Two parallel sets of equal difficulty;
 * gold answers were derived from the raw metadata (not from Shadowgraph's own inferences).
 */
export interface StudyTask {
  id: string;
  set: "A" | "B";
  kind: "identity" | "batch" | "duplicate";
  prompt: string;
  /** Gold: the set of file names the correct answer contains. */
  gold: string[];
}

export const STUDY_TASKS: StudyTask[] = [
  {
    id: "A1",
    set: "A",
    kind: "identity",
    prompt:
      "List every file that Neal Gross authored or last edited, under any spelling of his name.",
    gold: [
      "000257.rtf",
      "000258.rtf",
      "004156.rtf",
      "005313.doc",
      "006800.doc",
      "011900.doc",
      "018686.doc",
    ],
  },
  {
    id: "A2",
    set: "A",
    kind: "batch",
    prompt: "File 002441.ppt was produced in the same work session as other files. Which files?",
    gold: ["006024.ppt", "007638.ppt", "007657.ppt", "015754.ppt"],
  },
  {
    id: "A3",
    set: "A",
    kind: "duplicate",
    prompt: "Which file is an exact copy of 006786.pdf?",
    gold: ["006785.pdf"],
  },
  {
    id: "B1",
    set: "B",
    kind: "identity",
    prompt:
      "List every file that Trish Johnson authored or last edited, under any spelling of her name.",
    gold: ["004591.ppt", "004594.ppt", "004595.ppt", "009940.xls", "010467.ppt", "019533.ppt"],
  },
  {
    id: "B2",
    set: "B",
    kind: "batch",
    prompt: "File 003993.xls was produced in the same work session as other files. Which files?",
    gold: ["010276.xls", "013356.xls", "017615.xls"],
  },
  {
    id: "B3",
    set: "B",
    kind: "duplicate",
    prompt: "Which file is an exact copy of 013764.html?",
    gold: ["003937.html"],
  },
];

/** Latin-square orders: participant n uses ORDERS[(n-1) % 4]. */
export const ORDERS: { condition: "shadowgraph" | "spreadsheet"; set: "A" | "B" }[][] = [
  [
    { condition: "shadowgraph", set: "A" },
    { condition: "spreadsheet", set: "B" },
  ],
  [
    { condition: "spreadsheet", set: "A" },
    { condition: "shadowgraph", set: "B" },
  ],
  [
    { condition: "shadowgraph", set: "B" },
    { condition: "spreadsheet", set: "A" },
  ],
  [
    { condition: "spreadsheet", set: "B" },
    { condition: "shadowgraph", set: "A" },
  ],
];

/** Scores a free-text answer: precision/recall of the gold file names it mentions. */
export function scoreAnswer(
  answer: string,
  gold: string[],
): { precision: number; recall: number; f1: number; correct: boolean } {
  const found = new Set(answer.toLowerCase().match(/\d{6}\.[a-z0-9]{2,5}/g) ?? []);
  const g = new Set(gold.map((x) => x.toLowerCase()));
  const tp = [...found].filter((x) => g.has(x)).length;
  const precision = found.size ? tp / found.size : 0;
  const recall = g.size ? tp / g.size : 0;
  const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  return { precision, recall, f1, correct: precision === 1 && recall === 1 };
}

/** A logged study task: when it started and ended, and what was answered. */
export interface StudyEvent {
  participant_code: string;
  condition: string;
  started_at: string;
  finished_at: string | null;
  answer: string | null;
}

/** An answer meaning the participant gave up ("I don't know", "I do not know", any closing punctuation). */
export const isGiveUp = (answer: string | null): boolean =>
  /^\s*i\s*do(?:n'?t| not)\s*know[.!?…]*\s*$/i.test(answer ?? "");

const range = (xs: number[]) => (xs.length ? { min: Math.min(...xs), max: Math.max(...xs) } : null);
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/**
 * How the logged sessions actually ran, to compare with the written protocol: each participant's span from the
 * first task's start to the last task's end (minutes), the pause between the two tool blocks (seconds), and how long
 * participants worked on a task before giving up, per condition (seconds). Only finished tasks count.
 */
export function sessionTiming(events: StudyEvent[]): {
  session_minutes: { min: number; max: number } | null;
  block_gap_seconds: { min: number; max: number } | null;
  give_up_seconds: Record<string, { n: number; median: number | null; values: number[] }>;
} {
  const t = (s: string) => Date.parse(s);
  const done = events.filter((e) => e.finished_at);
  const byP = new Map<string, StudyEvent[]>();
  for (const e of done) byP.set(e.participant_code, [...(byP.get(e.participant_code) ?? []), e]);
  const spans: number[] = [];
  const gaps: number[] = [];
  for (const es of byP.values()) {
    const s = [...es].sort((a, b) => t(a.started_at) - t(b.started_at));
    spans.push((Math.max(...s.map((e) => t(e.finished_at!))) - t(s[0]!.started_at)) / 60_000);
    const i = s.findIndex((e) => e.condition !== s[0]!.condition);
    if (i > 0) gaps.push((t(s[i]!.started_at) - t(s[i - 1]!.finished_at!)) / 1000);
  }
  const give_up_seconds: Record<string, { n: number; median: number | null; values: number[] }> =
    {};
  for (const c of [...new Set(done.map((e) => e.condition))].sort()) {
    const values = done
      .filter((e) => e.condition === c && isGiveUp(e.answer))
      .map((e) => (t(e.finished_at!) - t(e.started_at)) / 1000)
      .sort((a, b) => a - b);
    give_up_seconds[c] = { n: values.length, median: median(values), values };
  }
  return { session_minutes: range(spans), block_gap_seconds: range(gaps), give_up_seconds };
}
