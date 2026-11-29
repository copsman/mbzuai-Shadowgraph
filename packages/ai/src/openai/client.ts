import OpenAI from "openai";
import { ReplayCache, type CacheMode } from "../cache";
import type { CallLog } from "../callLog";
import { withRetry } from "../callLog";

export interface OpenAiOptions {
  apiKey?: string;
  model: string;
  cacheMode: CacheMode;
  cacheDir: string | null;
  log: CallLog;
}

/** Thin JSON-output wrapper over Chat Completions with replay cache, retries and call logging. */
export class OpenAiJson {
  private client: OpenAI | null;
  private caches = new Map<string, ReplayCache>();

  constructor(readonly opts: OpenAiOptions) {
    this.client = opts.apiKey
      ? new OpenAI({ apiKey: opts.apiKey, timeout: 60_000, maxRetries: 0 })
      : null;
  }

  get model(): string {
    return this.opts.model;
  }

  private cache(task: string): ReplayCache {
    const ns = `openai-${task}`;
    if (!this.caches.has(ns))
      this.caches.set(ns, new ReplayCache(ns, this.opts.cacheMode, this.opts.cacheDir));
    return this.caches.get(ns)!;
  }

  async complete<T>(args: {
    task: string;
    promptVersion: string;
    system: string;
    user: string;
    schemaName: string;
    schema: Record<string, unknown>;
  }): Promise<{ value: T; hit: boolean; latencyMs: number }> {
    const t0 = Date.now();
    const parts = {
      provider: "openai",
      model: this.opts.model,
      v: args.promptVersion,
      system: args.system,
      user: args.user,
      schema: args.schema,
    };
    try {
      const { value, hit } = await this.cache(args.task).getOrCall(parts, async () => {
        if (!this.client)
          throw new Error("OPENAI_API_KEY is not set and the response is not cached");
        const res = await withRetry(() =>
          this.client!.chat.completions.create({
            model: this.opts.model,
            messages: [
              { role: "system", content: args.system },
              { role: "user", content: args.user },
            ],
            response_format: {
              type: "json_schema",
              json_schema: { name: args.schemaName, strict: true, schema: args.schema },
            },
            reasoning_effort: "low",
          } as never),
        );
        const r = res as unknown as {
          choices: { message: { content: string | null } }[];
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const content = r.choices[0]?.message.content ?? "{}";
        return { json: JSON.parse(content) as T, usage: r.usage ?? {} };
      });
      const latencyMs = Date.now() - t0;
      await this.opts.log.log({
        provider: "openai",
        model: this.opts.model,
        task: args.task,
        prompt_version: args.promptVersion,
        cache_hit: hit,
        latency_ms: latencyMs,
        input_tokens: hit ? undefined : value.usage.prompt_tokens,
        output_tokens: hit ? undefined : value.usage.completion_tokens,
      });
      return { value: value.json, hit, latencyMs };
    } catch (err) {
      await this.opts.log.log({
        provider: "openai",
        model: this.opts.model,
        task: args.task,
        prompt_version: args.promptVersion,
        cache_hit: false,
        latency_ms: Date.now() - t0,
        error: String((err as Error).message),
      });
      throw err;
    }
  }
}
