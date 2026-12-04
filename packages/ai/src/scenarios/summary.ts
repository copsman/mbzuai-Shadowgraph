import { z } from "zod";
import { groundingCheck } from "../nl2sql/grounding";
import type { OpenAiJson } from "../openai/client";
import { nullOnMalformed } from "../output";

/** Version of the case-summary prompt; part of the replay cache key. */
export const CASE_SUMMARY_PROMPT_VERSION = "case-summary-v1";

/** The model's answer, validated with zod (the JSON schema the API enforces is in summarizeCase). */
export const CaseSummaryOutput = z.object({ summary: z.string() });

export interface CaseFacts {
  scenario: "leak" | "author" | "footprint" | "tampering";
  subject: string;
  leads: { label: string; score: number; evidence: string[] }[];
  related?: { label: string; score: number; evidence: string[] }[];
  counts?: Record<string, number>;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const first = (e: string[]) => e[0] ?? "no recorded evidence";

/** Deterministic summary (fallback and baseline). */
export function templateCaseSummary(f: CaseFacts): string {
  const top = f.leads[0];
  switch (f.scenario) {
    case "leak": {
      if (!top)
        return `No file in the collection resembles “${f.subject}” closely enough to be its source.`;
      const s = [
        `The most likely source of “${f.subject}” is “${top.label}” (score ${pct(top.score)}: ${first(top.evidence)}).`,
      ];
      const who = f.related?.[0];
      if (who)
        s.push(
          `The strongest lead is ${who.label} (score ${pct(who.score)}: ${first(who.evidence)}).`,
        );
      const more = f.leads.length - 1;
      if (more > 0)
        s.push(
          more === 1
            ? "1 other file is a possible source."
            : `${more} other files are possible sources.`,
        );
      return s.join(" ");
    }
    case "author":
      return top
        ? `The most likely author of “${f.subject}” is ${top.label} (score ${pct(top.score)}: ${first(top.evidence)}).${f.leads[1] ? ` Next is ${f.leads[1].label} (${pct(f.leads[1].score)}).` : ""}`
        : `No person in the collection resembles the author of “${f.subject}”.`;
    case "footprint":
      return `${f.subject} appears in ${f.counts?.files ?? 0} files${top ? `; the closest collaborator is ${top.label} (${first(top.evidence)})` : ""}.`;
    case "tampering":
      return top
        ? `${f.leads.length} file${f.leads.length === 1 ? "" : "s"} in ${f.subject} show signs of altered metadata; the strongest is “${top.label}” (${first(top.evidence)}).`
        : `No file in ${f.subject} shows signs of altered metadata.`;
  }
}

/**
 * Case summary for investigation scenarios (US-20 – US-23): GPT writes 2-4 sentences from the scenario's facts only;
 * the summary is shown only if groundingCheck finds every name and number in those facts, otherwise the template.
 */
export async function summarizeCase(
  facts: CaseFacts,
  llm: OpenAiJson | null,
): Promise<{ summary: string; source: string; grounded: boolean; unsupported: string[] }> {
  const template = templateCaseSummary(facts);
  if (!llm || facts.leads.length === 0)
    return { summary: template, source: "template", grounded: true, unsupported: [] };
  const answer = await nullOnMalformed(
    llm.complete({
      task: "case-summary",
      promptVersion: CASE_SUMMARY_PROMPT_VERSION,
      system:
        "You brief an investigator on the result of a document-metadata analysis. Using ONLY the facts JSON, write 2-4 plain " +
        "sentences (max 80 words): the strongest leads and why (quote the evidence), and how confident the scores are. Quote " +
        "names and titles exactly, use only numbers from the facts (scores may be written as percentages), and never claim " +
        "guilt or intent: these are leads to verify.",
      user: JSON.stringify({
        ...facts,
        leads: facts.leads.slice(0, 5),
        related: facts.related?.slice(0, 5),
      }),
      schemaName: "case_summary",
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["summary"],
        properties: { summary: { type: "string" } },
      },
      output: CaseSummaryOutput,
    }),
  );
  if (!answer) return { summary: template, source: "template", grounded: false, unsupported: [] };
  const { value } = answer;
  // scores may be quoted as percentages, whole or with one decimal (0.885 -> 89% or 88.5%)
  const percents = [...facts.leads, ...(facts.related ?? [])].flatMap((l) => [
    String(Math.round(l.score * 100)), // 89
    (Math.round(l.score * 1000) / 10).toFixed(1), // 88.5, 75.0
  ]);
  const check = groundingCheck(value.summary, [facts], percents);
  return check.grounded
    ? { summary: value.summary, source: llm.model, grounded: true, unsupported: [] }
    : { summary: template, source: "template", grounded: false, unsupported: check.unsupported };
}
