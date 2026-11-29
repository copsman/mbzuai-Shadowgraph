/** Records unit-test line coverage of the core and ai packages (run after `pnpm coverage`). */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { ROOT, writeResult } from "./lib";

const f = path.join(ROOT, "coverage/coverage-summary.json");
if (!existsSync(f)) throw new Error("run `pnpm coverage` first");
const total = (JSON.parse(readFileSync(f, "utf8")) as { total: Record<string, { pct: number }> })
  .total;
writeResult("coverage", total, { "tests.core_ai_line_coverage": total.lines!.pct / 100 });
console.log(total.lines);
