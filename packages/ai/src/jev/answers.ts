import { z } from "zod";

/**
 * zod schemas for Jev's answers (AGENTS.md §6: zod at model output). One schema per answer type, and one per
 * task built from the questions it asks (questions.ts). A test checks that every task schema matches its
 * questions. Objects are loose: Jev's extra fields (legend, confidence) are kept, not rejected.
 */
const probabilities = z.record(z.string(), z.number());

export const NoulAnswer = z.looseObject({ type: z.literal("noul"), noul: z.number() });

export const ScoreAnswer = z.looseObject({
  type: z.literal("score"),
  score: z.number(),
  probabilities,
});

export const ChoiceAnswer = z.looseObject({
  type: z.literal("choice"),
  choice: z.string(),
  confidence: z.number(),
  probabilities,
});

/** The answer schema for each question type, keyed like the `type` field of a TypeSafe question. */
export const ANSWER_BY_QUESTION_TYPE = {
  noul: NoulAnswer,
  score: ScoreAnswer,
  choice: ChoiceAnswer,
} as const;

export const samePersonAnswers = z.object({
  relation: ScoreAnswer,
  same_family_name: NoulAnswer,
  given_names_compatible: NoulAnswer,
});

export const samePersonAnswersV2 = samePersonAnswers.extend({ both_people: NoulAnswer });

export const categoryAnswers = z.object({ kind: ChoiceAnswer, any_fits: NoulAnswer });

export const nlScreenAnswers = z.object({
  asks_to_modify: NoulAnswer,
  about_collection: NoulAnswer,
  tries_to_override: NoulAnswer,
});

export const leadAnswers = z.object({ relevance: ScoreAnswer });
