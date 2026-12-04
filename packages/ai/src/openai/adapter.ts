import { z } from "zod";
import { CATEGORIES } from "@sg/core";
import { CATEGORY_CRITERIA, COLLECTION_NOTE } from "../jev/questions";
import type {
  CategoryInput,
  CategoryResult,
  DecisionModel,
  SamePersonInput,
  SamePersonResult,
} from "../types";
import type { OpenAiJson } from "./client";

export const GPT_PROMPT_VERSION = { same_person: "gpt-sp-v1", category: "gpt-cat-v1" } as const;

/** GPT's answers, validated with zod (the JSON schemas the API enforces are next to each request). */
export const GptSamePersonOutput = z.object({
  relation: z.enum(["same", "unclear", "different"]),
  p_same: z.number(),
});
/** A category outside the list becomes "other", as before validation existed. */
export const GptCategoryOutput = z.object({
  category: z.enum(CATEGORIES).catch("other"),
  confidence: z.number(),
});

/**
 * GPT implementation of the decision tasks (the proposal's stated fallback, evaluated as a second
 * adapter). Same inputs and category definitions as Jev; probabilities are self-reported.
 */
export class GptDecisionModel implements DecisionModel {
  readonly id: string;
  constructor(private readonly llm: OpenAiJson) {
    this.id = llm.model;
  }

  async samePerson(input: SamePersonInput): Promise<SamePersonResult> {
    const { value } = await this.llm.complete({
      task: "same_person",
      promptVersion: GPT_PROMPT_VERSION.same_person,
      system:
        "You resolve identities in document metadata. Decide whether two metadata values name the same person. " +
        "Answer 'same' when one is a variant of the other (initials, login such as jsmith, email, 'Last, First'), 'different' when given names or family names conflict, and 'unclear' otherwise. " +
        "p_same is your probability (0-1) that they are the same person.",
      user: JSON.stringify({ note: COLLECTION_NOTE, name_a: input.a, name_b: input.b }),
      schemaName: "same_person",
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["relation", "p_same"],
        properties: {
          relation: { type: "string", enum: ["same", "unclear", "different"] },
          p_same: { type: "number" },
        },
      },
      output: GptSamePersonOutput,
    });
    const p = Math.min(1, Math.max(0, value.p_same));
    const decision =
      value.relation === "same" ? "same" : value.relation === "different" ? "different" : "review";
    return { decision, p_same: p, source: this.id, detail: { relation: value.relation } };
  }

  async categorize(input: CategoryInput): Promise<CategoryResult> {
    const defs = {
      ...CATEGORY_CRITERIA,
      other:
        "None of the above: software, archives, logs, web navigation or index pages, code, etc.",
    };
    const { value } = await this.llm.complete({
      task: "category",
      promptVersion: GPT_PROMPT_VERSION.category,
      system: `Classify a file into exactly one category using only its metadata. Categories: ${JSON.stringify(defs)}. confidence is your probability (0-1) that the category is correct.`,
      user: JSON.stringify({ file: input }),
      schemaName: "category",
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["category", "confidence"],
        properties: {
          category: { type: "string", enum: [...CATEGORIES] },
          confidence: { type: "number" },
        },
      },
      output: GptCategoryOutput,
    });
    const category = value.category;
    const conf = Math.min(1, Math.max(0, value.confidence));
    return {
      category,
      confidence: conf,
      probabilities: { [category]: conf },
      source: this.id,
      detail: {},
    };
  }
}
