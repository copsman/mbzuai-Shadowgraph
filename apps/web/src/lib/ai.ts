import "server-only";
import { createModels } from "@sg/ai";
import { getSql } from "@sg/db";

let models: ReturnType<typeof createModels> | undefined;

/** Model clients for the web server. Responses are logged to llm_calls; no disk cache on serverless. */
export function ai() {
  models ??= createModels({
    cacheDir: null,
    sql: getSql(),
    config: { ...loadCfg(), AI_CACHE_MODE: "live" },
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
    AI_CACHE_DIR: undefined,
  };
}
