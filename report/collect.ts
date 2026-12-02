/**
 * Collects the facts the report needs that are not evaluation results: test counts per layer (listed, not run),
 * the number of pages the accessibility scans cover, and graph sizes from the local database. Writes
 * report/data/inventory.json, which is committed so the report builds without a database.
 *
 *   pnpm report:collect
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closeSql, getSql } from "@sg/db";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const run = (cmd: string, args: string[]) =>
  execFileSync(cmd, args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 });

const vitestCount = (project: string) =>
  (JSON.parse(run("pnpm", ["-s", "vitest", "list", "--project", project, "--json"])) as unknown[]).length;
const e2e = Number(/Total: (\d+) tests?/.exec(run("pnpm", ["-s", "exec", "playwright", "test", "--list"]))?.[1]);

// pages in the main light/dark axe scan (tests/e2e/ui.spec.ts) plus the login page
const ui = readFileSync(path.join(ROOT, "tests/e2e/ui.spec.ts"), "utf8");
const scan = /accessibility violations on the main pages[\s\S]*?for \(const url of \[([\s\S]*?)\]\)/.exec(ui);
const a11yPages = (scan ? (scan[1]!.match(/"\//g) ?? []).length : 0) + 1;

const sql = getSql();
const [g] = await sql<{ edges: number; identities: number; persons: number }[]>`
  select (select count(*) from edges)::int as edges, (select count(*) from identities)::int as identities,
         (select count(*) from persons)::int as persons`;
await closeSql();

const inventory = {
  tests: {
    unit: vitestCount("unit"),
    web: vitestCount("web"),
    integration: vitestCount("integration"),
    e2e,
    a11yPages,
  },
  data: g,
};
mkdirSync(path.join(ROOT, "report/data"), { recursive: true });
writeFileSync(path.join(ROOT, "report/data/inventory.json"), JSON.stringify(inventory, null, 2) + "\n");
console.log(JSON.stringify(inventory));
