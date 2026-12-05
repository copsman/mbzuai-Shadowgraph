/**
 * Which writer explains an edge in plain English. The template is the default: blind AI raters preferred it to
 * GPT's sentences (24 to 0, with 4 ties; eval/results/explanations.md), and it needs no key. EDGE_EXPLANATIONS=llm
 * turns GPT on, with the template as its fallback; it needs OPENAI_API_KEY.
 */
export type ExplanationMode = "template" | "llm";

type Env = Record<string, string | undefined>;

export function edgeExplanationMode(env: Env = process.env): ExplanationMode {
  return env.EDGE_EXPLANATIONS?.trim().toLowerCase() === "llm" && !!env.OPENAI_API_KEY
    ? "llm"
    : "template";
}

/** Sources written by the template: "template", or "template-fallback" when the model's sentence was rejected. */
export function isTemplateSource(source: string | null | undefined): boolean {
  return source === "template" || source === "template-fallback";
}

/**
 * Whether a stored explanation fits the configured mode. Explanations are generated once and cached on the edge;
 * one from the other mode (for instance GPT text cached before the template became the default) is not shown and
 * is regenerated on the next request. A template-fallback counts as the model's attempt in llm mode.
 */
export function explanationIsCurrent(
  stored: { explanation: string | null; explanation_source: string | null },
  mode: ExplanationMode,
): boolean {
  if (!stored.explanation || !stored.explanation_source) return false;
  return mode === "template"
    ? isTemplateSource(stored.explanation_source)
    : stored.explanation_source !== "template";
}
