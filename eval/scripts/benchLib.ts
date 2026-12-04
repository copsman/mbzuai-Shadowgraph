/**
 * Pure helpers for the v1.2 feature benchmarks (docs/evaluation.md, "v1.2 feature benchmarks"). No I/O, so they
 * are unit-tested (benchLib.test.ts) and the benchmark scripts stay thin.
 */
import { titleSimilarity, titleWords, type CandidateFile, type LeakInput } from "@sg/core";

/** 1-based rank of the first item that matches, or null when none does. */
export function rankOf<T>(items: readonly T[], hit: (t: T) => boolean): number | null {
  const i = items.findIndex(hit);
  return i < 0 ? null : i + 1;
}

/** True when a rank exists and is within the top k. */
export const inTop = (rank: number | null, k: number) => rank !== null && rank <= k;

/** Generic words added to a perturbed title (pre-registered list). */
export const ADDED_WORDS = ["final", "draft", "copy", "revised", "v2"] as const;

/**
 * Level-B title perturbation: drop one significant title word (one counted by `titleWords`) and append one word
 * from ADDED_WORDS, both chosen by the seeded generator. Titles with fewer than two significant words are kept.
 */
export function perturbTitle(title: string, rand: () => number): string {
  const tokens = title.split(/\s+/).filter(Boolean);
  const significant = new Set(titleWords(title));
  const idx = tokens
    .map((t, i) => ({ i, w: titleWords(t)[0] }))
    .filter((x) => x.w !== undefined && significant.has(x.w))
    .map((x) => x.i);
  if (significant.size < 2) return title;
  const drop = idx[Math.floor(rand() * idx.length)]!;
  const word = ADDED_WORDS[Math.floor(rand() * ADDED_WORDS.length)]!;
  return [...tokens.filter((_, i) => i !== drop), word].join(" ");
}

/** A random 64-hex-digit hash from the seeded generator (the leaked copy is a different file). */
export function fakeSha(rand: () => number): string {
  let s = "";
  for (let i = 0; i < 64; i++) s += Math.floor(rand() * 16).toString(16);
  return s;
}

export type LeakLevel = "A" | "B" | "C";
export const LEAK_LEVELS: readonly LeakLevel[] = ["A", "B", "C"];

/**
 * The synthetic leaked copy of a source file at a difficulty level:
 *  A — new hash, author and last editor removed, title kept;
 *  B — as A with the title perturbed;
 *  C — as B without organization and creation time.
 * The same generator state gives the same copy, so samples are reproducible.
 */
export function makeLeak(src: CandidateFile, level: LeakLevel, rand: () => number): LeakInput {
  const sha256 = fakeSha(rand);
  const title = level === "A" ? src.title : perturbTitle(src.title ?? "", rand);
  return {
    sha256,
    title,
    author: null,
    last_modified_by: null,
    company: level === "C" ? null : src.company,
    software: src.software,
    created_at: level === "C" ? null : src.created_at,
    camera: src.camera ?? null,
  };
}

/** Baseline for the leak benchmark: the same candidates ranked by title similarity alone (ties by id). */
export function titleOnlyRanking(leak: LeakInput, candidates: readonly CandidateFile[]) {
  return candidates
    .map((c) => ({ item: c, score: titleSimilarity(leak.title, c.title) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || a.item.id - b.item.id);
}

/** Share of true values with its count, for reporting. */
export function rate(xs: readonly boolean[]) {
  const k = xs.filter(Boolean).length;
  return { k, n: xs.length, p: xs.length ? k / xs.length : 0 };
}

/** Paired discordant counts for McNemar: b = only A correct, c = only B correct. */
export function discordant(a: readonly boolean[], b: readonly boolean[]) {
  let onlyA = 0;
  let onlyB = 0;
  a.forEach((x, i) => {
    if (x && !b[i]) onlyA++;
    if (!x && b[i]) onlyB++;
  });
  return { b: onlyA, c: onlyB };
}

/**
 * Simulated-user answers: correct when, for every gold group, the answer contains at least one of the group's
 * strings (case-insensitive). Example: [["000727"], ["hecker"]] needs both the file and the author.
 */
export const correctAnswer = (answer: string, gold: string[][]) =>
  gold.every((group) => group.some((g) => answer.toLowerCase().includes(g.toLowerCase())));

/** Correct answers among the questions whose id is (or is not) in `ids`, for subset analyses such as test items
 * that overlap the prompt's examples. */
export function subsetCorrect(
  items: readonly { id: string; correct: boolean }[],
  ids: ReadonlySet<string>,
  keep: "in" | "out",
) {
  return rate(items.filter((q) => ids.has(q.id) === (keep === "in")).map((q) => q.correct));
}

/** Accuracy, precision, recall and F1 of a yes/no prediction (positive = "same person"). */
export function binaryScores(pred: readonly boolean[], gold: readonly boolean[]) {
  if (pred.length !== gold.length) throw new Error("pred and gold differ in length");
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let correct = 0;
  pred.forEach((p, i) => {
    if (p && gold[i]) tp++;
    if (p && !gold[i]) fp++;
    if (!p && gold[i]) fn++;
    if (p === gold[i]) correct++;
  });
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  return {
    n: pred.length,
    correct,
    accuracy: pred.length ? correct / pred.length : 0,
    precision,
    recall,
    f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0,
  };
}
