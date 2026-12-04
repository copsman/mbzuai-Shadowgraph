import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { releaseTag } from "../report/load";

// One version for the whole repository (a blind grader found root 1.2.0, web 1.1.0 and CLI 1.0.0 at once).
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const version = (dir: string) =>
  (JSON.parse(readFileSync(path.join(ROOT, dir, "package.json"), "utf8")) as { version: string })
    .version;
const workspaces = ["apps", "packages"].flatMap((d) =>
  readdirSync(path.join(ROOT, d)).map((name) => `${d}/${name}`),
);

describe("repository version", () => {
  it("is the same in every workspace package", () => {
    expect(workspaces.length).toBeGreaterThanOrEqual(5);
    for (const w of workspaces) expect(version(w), w).toBe(version("."));
  });

  it("has release notes for the current version", () => {
    const tag = releaseTag(ROOT);
    expect(tag).toBe(`v${version(".")}`);
    expect(existsSync(path.join(ROOT, "docs/releases", `${tag}.md`))).toBe(true);
  });
});
