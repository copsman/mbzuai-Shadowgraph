import { z } from "zod";
import type { OpenAiJson } from "../openai/client";
import { groundingCheck } from "../nl2sql/grounding";
import { nullOnMalformed } from "../output";

export const EXPLAIN_PROMPT_VERSION = "explain-v2";

/** The model's answer, validated with zod (the JSON schema the API enforces is in explainEdge). */
export const ExplanationOutput = z.object({ sentence: z.string() });

export interface EdgeForExplanation {
  rule: string;
  evidence: {
    fields: { file_id?: number; field: string; value: string }[];
    detail?: Record<string, unknown>;
  };
  source_label: string;
  target_label: string;
}

const FIELD_WORDS: Record<string, string> = {
  author: "author",
  last_modified_by: "last editor",
  software: "authoring software",
  camera: "camera",
  created_at: "creation time",
  sha256: "content hash",
  "software+author": "software and author",
};

/** Deterministic template explanation (baseline and fallback). */
export function templateExplanation(e: EdgeForExplanation): string {
  const f = e.evidence.fields;
  const v = (field: string) => f.find((x) => x.field === field)?.value;
  switch (e.rule) {
    case "authored_by":
      return `${e.source_label} lists "${v("author")}" as its author.`;
    case "last_modified_by":
      return `${e.source_label} was last edited by "${v("last_modified_by")}".`;
    case "created_with":
      return `${e.source_label} was created with "${v("software")}".`;
    case "captured_with":
      return `${e.source_label} was captured with the camera "${v("camera")}".`;
    case "duplicate_of":
      return `${e.source_label} and ${e.target_label} have the same content hash.`;
    case "created_near": {
      const gap = e.evidence.detail?.gap_minutes;
      const ctx = f.find((x) => x.field !== "created_at");
      return `${e.source_label} and ${e.target_label} were created ${gap} minutes apart with the same ${FIELD_WORDS[ctx?.field ?? ""] ?? ctx?.field} ("${ctx?.value}").`;
    }
    default:
      return `${e.source_label} is linked to ${e.target_label} (${e.rule}).`;
  }
}

/**
 * One-sentence natural-language explanation of an edge, generated ONLY from its evidence (US-3).
 * Falls back to the template when the sentence is not grounded in the evidence or the answer is malformed.
 */
export async function explainEdge(
  e: EdgeForExplanation,
  llm: OpenAiJson | null,
): Promise<{ text: string; source: string; grounded: boolean; llm_text: string | null }> {
  const template = templateExplanation(e);
  if (!llm) return { text: template, source: "template", grounded: true, llm_text: null };
  const answer = await nullOnMalformed(
    llm.complete({
      task: "explain",
      promptVersion: EXPLAIN_PROMPT_VERSION,
      system:
        "Explain to an analyst, in ONE plain sentence (max 30 words), why two items in a document-metadata graph are connected. " +
        "Use only the evidence given; quote metadata values exactly; do not speculate about intent. Say what the shared metadata is and what it suggests.",
      // Only what the analyst sees: no internal ids.
      user: JSON.stringify({
        rule: e.rule,
        evidence: {
          fields: e.evidence.fields.map(({ field, value }) => ({ field, value })),
          detail: e.evidence.detail,
        },
        source: e.source_label,
        target: e.target_label,
      }),
      schemaName: "explanation",
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["sentence"],
        properties: { sentence: { type: "string" } },
      },
      output: ExplanationOutput,
    }),
  );
  if (!answer)
    return { text: template, source: "template-fallback", grounded: false, llm_text: null };
  const { value } = answer;
  const check = groundingCheck(value.sentence, [
    e.evidence,
    e.source_label,
    e.target_label,
    e.rule,
  ]);
  return check.grounded
    ? { text: value.sentence, source: llm.model, grounded: true, llm_text: value.sentence }
    : { text: template, source: "template-fallback", grounded: false, llm_text: value.sentence };
}
