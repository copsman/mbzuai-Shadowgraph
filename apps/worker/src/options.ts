import { InvalidArgumentError, Option } from "commander";
import type { ModelName } from "@sg/ai";

/**
 * Checks a `--model` value against the models a command accepts. An unknown name stops the command before it
 * reads the database or calls a model (it used to fail once per item and then crash).
 */
export function parseModelOption<const M extends readonly ModelName[]>(
  value: string,
  allowed: M,
): M[number] {
  const model = allowed.find((m) => m === value);
  if (model === undefined)
    throw new InvalidArgumentError(
      `unknown model "${value}"; choose one of: ${allowed.join(", ")}`,
    );
  return model;
}

/** `--model <name>` with a fixed list of choices (shown in --help) and the first one as the default. */
export function modelOption<const M extends readonly [ModelName, ...ModelName[]]>(
  allowed: M,
): Option {
  return new Option("--model <name>", "decision model")
    .choices(allowed)
    .default(allowed[0])
    .argParser((value: string) => parseModelOption(value, allowed));
}

/**
 * Numeric options. A bare `Number()` turned `--window abc` into NaN (every pair in a context became a
 * `created_near` edge scored NaN) and `--concurrency abc` into zero workers; these stop the command instead.
 */
function numberOption(value: string, what: string, ok: (n: number) => boolean): number {
  const n = value.trim() === "" ? Number.NaN : Number(value);
  if (!ok(n)) throw new InvalidArgumentError(`"${value}" is not ${what}`);
  return n;
}

/** A positive, finite number (e.g. `--window` in minutes). */
export const parsePositiveNumber = (value: string): number =>
  numberOption(value, "a positive number", (n) => Number.isFinite(n) && n > 0);

/** A positive whole number (e.g. `--concurrency`). */
export const parsePositiveInt = (value: string): number =>
  numberOption(value, "a positive whole number", (n) => Number.isSafeInteger(n) && n > 0);

/** A whole number that is zero or more (e.g. `--seed`). */
export const parseNonNegativeInt = (value: string): number =>
  numberOption(value, "a whole number of 0 or more", (n) => Number.isSafeInteger(n) && n >= 0);
