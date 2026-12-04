import type { z } from "zod";

export type ModelProvider = "typesafe" | "openai";

/**
 * A model answered, but the answer does not have the shape the caller asked for (AGENTS.md §6: zod at model
 * output). Thrown before the answer is recorded in the replay cache, so a malformed response is never replayed.
 * Callers with a deterministic fallback (templates) catch it and use the fallback.
 */
export class ModelOutputError extends Error {
  override readonly name = "ModelOutputError";

  constructor(
    readonly provider: ModelProvider,
    readonly task: string,
    readonly issues: string,
  ) {
    super(`${provider} ${task}: the model output does not match the expected schema (${issues})`);
  }
}

/** Validates a model answer against its zod schema and returns the typed value, or throws ModelOutputError. */
export function parseModelOutput<S extends z.ZodType>(
  schema: S,
  value: unknown,
  provider: ModelProvider,
  task: string,
): z.output<S> {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const issues = r.error.issues
    .slice(0, 5)
    .map((i) => `${i.path.length ? i.path.join(".") : "(root)"}: ${i.message}`)
    .join("; ");
  throw new ModelOutputError(provider, task, issues);
}

/** Resolves to null when the model's answer is malformed, so a caller with a template can use it instead. */
export function nullOnMalformed<T>(p: Promise<T>): Promise<T | null> {
  return p.catch((err: unknown) => {
    if (err instanceof ModelOutputError) return null;
    throw err;
  });
}

/** Parses the JSON text a model returned; text that is not JSON is a ModelOutputError, not a SyntaxError. */
export function parseModelJson(text: string, provider: ModelProvider, task: string): unknown {
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new ModelOutputError(provider, task, `not JSON: ${(err as Error).message}`);
  }
}
