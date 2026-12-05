import "server-only";
import { createModels, loadAiConfig } from "@sg/ai";
import { getSql } from "@sg/db";
import { webAiOptions } from "./aiOptions";

let models: ReturnType<typeof createModels> | undefined;

/**
 * Model clients for the web server. Responses are logged to llm_calls. Hosted there is no disk cache; a local run
 * can replay recorded calls (webAiOptions), which is how the keyless end-to-end tests exercise Ask. Keys and model
 * names come from the same zod-validated configuration as the worker and the evaluations (loadAiConfig); only the
 * cache mode is the web server's own.
 */
export function ai() {
  const { cacheDir, mode } = webAiOptions();
  models ??= createModels({
    cacheDir,
    sql: getSql(),
    config: loadAiConfig({ ...process.env, AI_CACHE_MODE: mode }),
  });
  return models;
}
