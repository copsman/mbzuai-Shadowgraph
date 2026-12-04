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
