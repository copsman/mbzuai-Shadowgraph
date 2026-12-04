import path from "node:path";
import type { Sql } from "@sg/db";
import { RuleBaseline } from "./baselines";
import { CallLog } from "./callLog";
import { loadAiConfig, type AiConfig } from "./config";
import { JevModel } from "./jev/adapter";
import { GptDecisionModel } from "./openai/adapter";
import { OpenAiJson } from "./openai/client";
import type { DecisionModel } from "./types";

export const MODEL_NAMES = ["jev", "jev-v2", "gpt", "gpt-large", "baseline"] as const;
export type ModelName = (typeof MODEL_NAMES)[number];

/** Models `sg identities --model` accepts (the default first). */
export const IDENTITY_MODELS = [
  "jev-v2",
  "jev",
  "gpt",
  "gpt-large",
  "baseline",
] as const satisfies readonly ModelName[];
/** Models `sg categorize --model` accepts (the default first; identity v2 has no category variant). */
export const CATEGORY_MODELS = [
  "jev",
  "gpt",
  "gpt-large",
  "baseline",
] as const satisfies readonly ModelName[];

export interface ModelFactoryOptions {
  cacheDir: string | null;
  sql?: Sql | null;
  config?: AiConfig;
  log?: CallLog;
}

export const LARGE_GPT_MODEL = "gpt-5.5-2026-04-23";

/** Builds the configured models with dependency injection of cache, config and call log. */
export function createModels(opts: ModelFactoryOptions) {
  const cfg = opts.config ?? loadAiConfig();
  const log = opts.log ?? new CallLog(opts.sql ?? null);
  const cacheDir = opts.cacheDir ? path.resolve(opts.cacheDir) : null;
  const jev = new JevModel({
    apiKey: cfg.JEV_API_KEY,
    model: cfg.JEV_MODEL,
    cacheMode: cfg.AI_CACHE_MODE,
    cacheDir,
    log,
  });
  const llm = new OpenAiJson({
    apiKey: cfg.OPENAI_API_KEY,
    model: cfg.OPENAI_MODEL,
    cacheMode: cfg.AI_CACHE_MODE,
    cacheDir,
    log,
  });
  const llmLarge = new OpenAiJson({
    apiKey: cfg.OPENAI_API_KEY,
    model: LARGE_GPT_MODEL,
    cacheMode: cfg.AI_CACHE_MODE,
    cacheDir,
    log,
  });
  const jevV2: DecisionModel = {
    id: `${jev.id}+v2`,
    samePerson: (i) => jev.samePersonV2(i),
    categorize: (i) => jev.categorize(i),
  };
  const models: Record<ModelName, DecisionModel> = {
    jev,
    "jev-v2": jevV2,
    gpt: new GptDecisionModel(llm),
    "gpt-large": new GptDecisionModel(llmLarge),
    baseline: new RuleBaseline(),
  };
  return { cfg, log, jev, llm, llmLarge, models };
}
