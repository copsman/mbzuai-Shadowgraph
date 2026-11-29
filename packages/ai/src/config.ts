import { z } from "zod";

const schema = z.object({
  JEV_API_KEY: z.string().optional(),
  JEV_MODEL: z.string().default("jev-1.14.0"),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default("gpt-5.4-mini-2026-03-17"),
  AI_CACHE_MODE: z.enum(["live", "replay", "auto"]).default("auto"),
  AI_CACHE_DIR: z.string().optional(),
});
export type AiConfig = z.infer<typeof schema>;

export function loadAiConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
  return schema.parse(env);
}

/**
 * USD per 1M tokens, used to log the cost of each call. Jev bills input tokens only.
 * OpenAI prices are list prices at the time of the evaluation (see README) and are estimates.
 */
export const PRICES: Record<string, { input: number; output: number }> = {
  "jev-1.14.0": { input: 0.042, output: 0 },
  "jev-1.13.0": { input: 0.042, output: 0 },
  "gpt-5.4-mini-2026-03-17": { input: 0.4, output: 1.6 },
  "gpt-5.5-2026-04-23": { input: 2.5, output: 10 },
};

export function costUsd(model: string, inputTokens = 0, outputTokens = 0): number | null {
  const p = PRICES[model];
  if (!p) return null;
  return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
}
