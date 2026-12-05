/**
 * Checks the rendered report PDF against the brief (see scripts/report/pdf-checks.ts). Run through report/check.sh,
 * which builds the document and converts it with LibreOffice first.
 *
 *   tsx report/check-pdf.ts report/out/Shadowgraph_Final_Report.pdf [--commit <ref>] [--submission]
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv, PROCESS_SECRETS, secretsToGuard } from "../scripts/report/access";
import { releaseTag } from "../scripts/report/load";
import { checkReportPdf, freeSpaceBelow } from "../scripts/report/pdf-checks";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 << 20 });
const [pdf, ...argv] = process.argv.slice(2);
if (!pdf) throw new Error("usage: check-pdf.ts <pdf> [--commit <ref>] [--submission]");
const arg = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const submission = argv.includes("--submission");
const tagged = (t: string) => {
  try {
    run("git", ["rev-parse", "--verify", "--quiet", `${t}^{commit}`]);
    return true;
  } catch {
    return false;
  }
};
// the same default as build-report.ts
const TAG = releaseTag(ROOT);
const ref = arg("--commit") ?? (tagged(TAG) ? TAG : "HEAD");
const sha = run("git", ["rev-parse", `${ref}^{commit}`]).trim();

// secret values must never reach the committed document; the submission copy may hold only the shared credentials
// (scripts/report/access.ts), never the session-signing key, the load token or any other secret
const envFile = path.join(ROOT, ".data/secrets.env");
const env = existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {};
for (const k of PROCESS_SECRETS) {
  const v = process.env[k]?.trim();
  if (v && !env[k]) env[k] = v;
}
const secrets = secretsToGuard(env, submission);

const info = run("pdfinfo", [pdf]);
const pageSize = /^Page size:\s*(.*)$/m.exec(info)?.[1] ?? "";
const pages = run("pdftotext", ["-layout", pdf, "-"]).split("\f").slice(0, Number(/^Pages:\s*(\d+)/m.exec(info)?.[1]));

const result = checkReportPdf({ pages, pageSize }, { sha, repoUrl: "https://github.com/copsman/mbzuai-Shadowgraph", maxMainPages: 4, secrets });

// room left on the last main page (A4 is 841.89 pt high; the bottom margin is 2.5 cm = 70.87 pt)
const last = result.mainPages;
const bbox = run("pdftotext", ["-bbox", "-f", String(last), "-l", String(last), pdf, "-"]);
const bottoms = [...bbox.matchAll(/<word [^>]*yMax="([\d.]+)"/g)].map((m) => Number(m[1]));
const room = freeSpaceBelow(bottoms, 841.89 - 70.87);

console.log(`${path.relative(ROOT, pdf)}: ${pages.length} pages, ${result.mainPages} before Appendix A, commit ${sha.slice(0, 12)} (${ref})`);
console.log(`room left on page ${last}: ${room.toFixed(0)} pt (about ${Math.floor(room / 16)} lines of body text)`);
if (result.problems.length) {
  for (const p of result.problems) console.error(`✗ ${p}`);
  process.exit(1);
}
console.log(`✓ A4, ≤ 4 main pages, sections in order, repository URL and exact commit present, ${submission ? "only the shared credentials" : "no secrets"} (${Object.keys(secrets).length} secret values checked)`);
