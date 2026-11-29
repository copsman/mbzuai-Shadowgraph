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
