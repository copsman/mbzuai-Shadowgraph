import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { Command, InvalidArgumentError } from "commander";
import { describe, expect, it } from "vitest";
import { CATEGORY_MODELS, IDENTITY_MODELS, MODEL_NAMES } from "@sg/ai";
import { modelOption, parseModelOption } from "../src/options";

const run = promisify(execFile);
const ROOT = path.resolve(__dirname, "../../..");

describe("parseModelOption", () => {
  it.each(IDENTITY_MODELS)("accepts %s for identities", (m) => {
    expect(parseModelOption(m, IDENTITY_MODELS)).toBe(m);
  });
  it.each(["foo", "", "JEV", "jev-v3", " jev"])("rejects %j with the list of choices", (value) => {
    expect(() => parseModelOption(value, IDENTITY_MODELS)).toThrow(InvalidArgumentError);
    expect(() => parseModelOption(value, IDENTITY_MODELS)).toThrow(
      `unknown model "${value}"; choose one of: jev-v2, jev, gpt, gpt-large, baseline`,
    );
  });
  it("rejects identity v2 for categorize (it has no category variant)", () => {
    expect(() => parseModelOption("jev-v2", CATEGORY_MODELS)).toThrow(/choose one of: jev, gpt/);
  });
  it("only offers models the factory builds", () => {
    for (const m of [...IDENTITY_MODELS, ...CATEGORY_MODELS]) expect(MODEL_NAMES).toContain(m);
  });
});

describe("modelOption", () => {
  const parse = (args: string[]) => {
    const errors: string[] = [];
    const cmd = new Command()
      .exitOverride()
      .configureOutput({ writeErr: (s) => errors.push(s), writeOut: () => {} })
      .addOption(modelOption(CATEGORY_MODELS));
    try {
      cmd.parse(args, { from: "user" });
      return { model: cmd.opts().model as unknown, errors };
    } catch {
      return { model: undefined, errors };
    }
  };
  it("defaults to the first choice", () => {
    expect(parse([]).model).toBe("jev");
  });
  it("accepts a listed model", () => {
    expect(parse(["--model", "baseline"]).model).toBe("baseline");
  });
  it("stops on an unknown model with a clear message", () => {
    const r = parse(["--model", "foo"]);
    expect(r.model).toBeUndefined();
    expect(r.errors.join("")).toMatch(/argument 'foo' is invalid\. unknown model "foo"/);
  });
});

describe("sg CLI", () => {
  it.each(["identities", "categorize"])(
    "`sg %s --model foo` fails before touching the database",
    async (command) => {
      const err = await run(
        process.execPath,
        ["--import", "tsx", "apps/worker/src/cli.ts", command, "--model", "foo"],
        // an unreachable database: the command must fail on the option, not on a connection
        { cwd: ROOT, env: { ...process.env, DATABASE_URL: "postgres://nobody@127.0.0.1:1/none" } },
      ).catch((e: { code: number; stderr: string }) => e);
      expect(err).toMatchObject({ code: 1 });
      expect((err as { stderr: string }).stderr).toMatch(/unknown model "foo"; choose one of/);
      expect((err as { stderr: string }).stderr).not.toMatch(/ECONNREFUSED|warn/i);
    },
    20_000,
  );
});

describe("sg --version", () => {
  it("prints the repository version", async () => {
    const { stdout } = await run(
      process.execPath,
      ["--import", "tsx", "apps/worker/src/cli.ts", "--version"],
      { cwd: ROOT },
    );
    const root = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")) as {
      version: string;
    };
    expect(stdout.trim()).toBe(root.version);
  });
});
