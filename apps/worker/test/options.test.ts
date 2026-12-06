import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { Command, InvalidArgumentError } from "commander";
import { describe, expect, it } from "vitest";
import { CATEGORY_MODELS, IDENTITY_MODELS, MODEL_NAMES } from "@sg/ai";
import {
  modelOption,
  parseModelOption,
  parseNonNegativeInt,
  parsePositiveInt,
  parsePositiveNumber,
  parseThreadRange,
  parseThreadsOption,
} from "../src/options";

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

describe("numeric options (regression: bare Number() let NaN and 0 through)", () => {
  it.each([
    ["10", 10],
    ["2.5", 2.5],
    [" 7 ", 7],
  ])("--window accepts %j", (value, n) => {
    expect(parsePositiveNumber(value)).toBe(n);
  });
  it.each(["abc", "", " ", "0", "-5", "NaN", "Infinity", "1e999", "10min"])(
    "--window rejects %j",
    (value) => {
      expect(() => parsePositiveNumber(value)).toThrow(InvalidArgumentError);
      expect(() => parsePositiveNumber(value)).toThrow(`"${value}" is not a positive number`);
    },
  );
  it.each([
    ["8", 8],
    ["1", 1],
  ])("--concurrency accepts %j", (value, n) => {
    expect(parsePositiveInt(value)).toBe(n);
  });
  it.each(["abc", "", "0", "-1", "2.5", "1e20"])("--concurrency rejects %j", (value) => {
    expect(() => parsePositiveInt(value)).toThrow(/is not a positive whole number/);
  });
  it.each([
    ["0", 0],
    ["20261128", 20261128],
  ])("--seed accepts %j", (value, n) => {
    expect(parseNonNegativeInt(value)).toBe(n);
  });
  it.each(["abc", "", "-1", "1.5", "NaN"])("--seed rejects %j", (value) => {
    expect(() => parseNonNegativeInt(value)).toThrow(/is not a whole number of 0 or more/);
  });
  it("keeps numeric defaults and stops on a bad value through commander", () => {
    const parse = (args: string[]) => {
      const errors: string[] = [];
      const cmd = new Command()
        .exitOverride()
        .configureOutput({ writeErr: (s) => errors.push(s), writeOut: () => {} })
        .option("--window <minutes>", "window", parsePositiveNumber, 10);
      try {
        cmd.parse(args, { from: "user" });
        return { window: cmd.opts().window as unknown, errors };
      } catch {
        return { window: undefined, errors };
      }
    };
    expect(parse([]).window).toBe(10);
    expect(parse(["--window", "15"]).window).toBe(15);
    const bad = parse(["--window", "abc"]);
    expect(bad.window).toBeUndefined();
    expect(bad.errors.join("")).toMatch(
      /argument 'abc' is invalid\. "abc" is not a positive number/,
    );
  });
});

describe("--threads (regression: `0-abc` and `5-2` gave zero threads and an empty, successful extract)", () => {
  it.each([
    ["0", ["000"]],
    ["7", ["007"]],
    ["999", ["999"]],
    ["3-5", ["003", "004", "005"]],
    ["000-002", ["000", "001", "002"]],
    ["19-19", ["019"]],
    [" 1-2 ", ["001", "002"]],
  ])("accepts %j", (value, threads) => {
    expect(parseThreadRange(value)).toEqual(threads);
  });
  it("expands the default range to the 20 Govdocs1 threads 000-019", () => {
    const threads = parseThreadRange("0-19");
    expect(threads).toHaveLength(20);
    expect([threads[0], threads[19]]).toEqual(["000", "019"]);
  });
  it.each(["5-2", "19-0"])("rejects the reversed range %j", (value) => {
    expect(() => parseThreadRange(value)).toThrow(InvalidArgumentError);
    expect(() => parseThreadRange(value)).toThrow(/ends before it starts/);
  });
  it.each([
    "abc",
    "0-abc",
    "a-3",
    "1-2-3",
    "1.5",
    "0x10",
    "1e2",
    "",
    " ",
    "-",
    "3-",
    "-1",
    "-3-2",
    "1000",
    "0-1000",
  ])("rejects %j", (value) => {
    expect(() => parseThreadRange(value)).toThrow(InvalidArgumentError);
    expect(() => parseThreadRange(value)).toThrow(
      `"${value}" is not a thread range: use N or N-M with thread numbers from 0 to 999 (e.g. 0-19)`,
    );
  });
  it("keeps the text of a valid range for the run record and stops on a bad one", () => {
    expect(parseThreadsOption("0-19")).toBe("0-19");
    expect(() => parseThreadsOption("0-abc")).toThrow(/is not a thread range/);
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
  it.each([
    ["link", "--window", "abc", /"abc" is not a positive number/],
    ["extract", "--concurrency", "abc", /"abc" is not a positive whole number/],
    ["sample", "--seed", "-1", /"-1" is not a whole number of 0 or more/],
    ["extract", "--threads", "0-abc", /"0-abc" is not a thread range/],
    ["extract", "--threads", "5-2", /"5-2" is not a thread range: it ends before it starts/],
  ])(
    "`sg %s %s %s` fails before touching the database",
    async (command, option, value, message) => {
      const err = await run(
        process.execPath,
        ["--import", "tsx", "apps/worker/src/cli.ts", command, option, value],
        { cwd: ROOT, env: { ...process.env, DATABASE_URL: "postgres://nobody@127.0.0.1:1/none" } },
      ).catch((e: { code: number; stderr: string }) => e);
      expect(err).toMatchObject({ code: 1 });
      expect((err as { stderr: string }).stderr).toMatch(message);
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
