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

/** Govdocs1 has 1,000 zip threads, 000.zip to 999.zip; `sg extract` reads `<NNN>.zip` for each thread number. */
const MAX_THREAD = 999;

/**
 * `--threads N` or `N-M` (M ≥ N) as the zero-padded thread names `sg extract` reads. The old parser let `0-abc`
 * (NaN end) and `5-2` (reversed) through as zero threads, and `sg extract` then recorded a successful run with no
 * files; anything but whole thread numbers from 0 to 999 now stops the command.
 */
export function parseThreadRange(value: string): string[] {
  const m = /^(\d{1,3})(?:-(\d{1,3}))?$/.exec(value.trim());
  if (!m)
    throw new InvalidArgumentError(
      `"${value}" is not a thread range: use N or N-M with thread numbers from 0 to ${MAX_THREAD} (e.g. 0-19)`,
    );
  const start = Number(m[1]);
  const end = m[2] === undefined ? start : Number(m[2]);
  if (end < start)
    throw new InvalidArgumentError(`"${value}" is not a thread range: it ends before it starts`);
  return Array.from({ length: end - start + 1 }, (_, i) => String(start + i).padStart(3, "0"));
}

/** `--threads` for commander: stops on a bad range before any work, and keeps the text the run record stores. */
export function parseThreadsOption(value: string): string {
  parseThreadRange(value);
  return value;
}
