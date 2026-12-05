import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Client components may use @sg/ai and @sg/db for types only: a value import would pull the model clients, the SQL
// parser or the database driver into the browser bundle (AskPanel's AskResponse is derived from AskResult this way).
const SRC = path.resolve(__dirname, "../src");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
const clientFiles = files(SRC).filter((f) =>
  /^\s*["']use client["']/.test(readFileSync(f, "utf8")),
);
const SERVER_PACKAGE = /^\s*import\s+(?!type\b)[^;]*?from\s+["']@sg\/(ai|db)(\/[^"']*)?["']/m;

describe("client bundle", () => {
  it("finds the client components", () => {
    expect(clientFiles.map((f) => path.basename(f))).toContain("AskPanel.tsx");
  });

  it.each(clientFiles.map((f) => [path.relative(SRC, f), f]))(
    "%s imports @sg/ai and @sg/db only as types",
    (_rel, file) => {
      expect(readFileSync(file, "utf8")).not.toMatch(SERVER_PACKAGE);
    },
  );

  it("recognises a value import (self-check)", () => {
    expect('import { ask } from "@sg/ai";').toMatch(SERVER_PACKAGE);
    expect('import { getSql } from "@sg/db/client";').toMatch(SERVER_PACKAGE);
    expect('import type { AskResult } from "@sg/ai";').not.toMatch(SERVER_PACKAGE);
  });
});
