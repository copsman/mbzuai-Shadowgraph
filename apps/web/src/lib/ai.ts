import "server-only";
import { createModels } from "@sg/ai";
import { getSql } from "@sg/db";
import { webAiOptions } from "./aiOptions";

let models: ReturnType<typeof createModels> | undefined;

/**
 * Model clients for the web server. Responses are logged to llm_calls. Hosted there is no disk cache; a local run
 * can replay recorded calls (webAiOptions), which is how the keyless end-to-end tests exercise Ask.
 */
export function ai() {
  const { cacheDir, mode } = webAiOptions();
  models ??= createModels({
    cacheDir,
    sql: getSql(),
    config: { ...loadCfg(), AI_CACHE_MODE: mode },
  });
  return models;
}

function loadCfg() {
  return {
    JEV_API_KEY: process.env.JEV_API_KEY,
    JEV_MODEL: process.env.JEV_MODEL ?? "jev-1.14.0",
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    OPENAI_MODEL: process.env.OPENAI_MODEL ?? "gpt-5.4-mini-2026-03-17",
    AI_CACHE_MODE: "live" as const,
  };
}
