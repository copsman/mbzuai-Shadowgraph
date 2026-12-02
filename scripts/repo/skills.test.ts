/** Keeps the agent instructions honest: skills are well-formed, indexed in AGENTS.md, and the documented
 *  branch rule matches the one CI enforces. */
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { AGENTS, BRANCH_TYPES } from "./conventions";

const ROOT = path.resolve(__dirname, "../..");
const SKILLS = path.join(ROOT, ".claude/skills");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const lock = JSON.parse(read("skills-lock.json")) as { skills: Record<string, { source: string }> };
const dirs = readdirSync(SKILLS, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();
const thirdParty = Object.keys(lock.skills).sort();
const project = dirs.filter((d) => !thirdParty.includes(d));
const agentsMd = read("AGENTS.md");

function frontMatter(text: string): Record<string, string> {
  const m = /^---\n([\s\S]*?)\n---/.exec(text);
  if (!m) return {};
  const out: Record<string, string> = {};
  let key = "";
  for (const line of m[1]!.split("\n")) {
    const kv = /^([a-z-]+):\s?(.*)$/.exec(line);
    if (kv) {
      key = kv[1]!;
      out[key] = kv[2]!.replace(/^\|$/, "").replace(/^"(.*)"$/, "$1");
    } else if (key) out[key] += ` ${line.trim()}`;
  }
  return out;
}

describe("agent skills", () => {
  it("has the expected project skills", () => {
    expect(project).toEqual(
      expect.arrayContaining([
        "git-workflow",
        "testing",
        "jev-questions",
        "nl2sql-safety",
        "run-evaluations",
      ]),
    );
  });

  it.each(dirs)("%s has a SKILL.md with a matching name and a usable description", (d) => {
    const fm = frontMatter(readFileSync(path.join(SKILLS, d, "SKILL.md"), "utf8"));
    expect(fm.name).toBe(d);
    expect(fm.description?.trim().length).toBeGreaterThan(40);
    expect(fm.description!.length).toBeLessThanOrEqual(1024);
  });

  it("every project skill is indexed in AGENTS.md and every third-party skill is pinned and documented", () => {
    for (const s of project) expect(agentsMd).toContain(`| \`${s}\``);
    const doc = read("docs/agent-skills.md");
    for (const s of thirdParty) {
      expect(dirs).toContain(s);
      expect(doc).toContain(`\`${s}\``);
    }
  });

  it(".agents/skills points at the same folder (one source for every agent)", () => {
    expect(existsSync(path.join(ROOT, ".agents/skills"))).toBe(true);
    expect(realpathSync(path.join(ROOT, ".agents/skills"))).toBe(realpathSync(SKILLS));
  });
});

describe("documented rules match the enforced rules", () => {
  const docs = [agentsMd, read("CONTRIBUTING.md"), read(".claude/skills/git-workflow/SKILL.md")];
  it.each(docs.map((d, i) => [["AGENTS.md", "CONTRIBUTING.md", "git-workflow"][i]!, d]))(
    "%s names every agent and branch type that CI accepts",
    (_name, text) => {
      for (const a of AGENTS) expect(text).toContain(a);
      for (const t of BRANCH_TYPES) expect(text).toContain(t);
      expect(text).toMatch(/<agent>\/<type>\/<topic>/);
    },
  );
  it("CLAUDE.md imports AGENTS.md", () =>
    expect(read("CLAUDE.md").split("\n")[0]).toBe("@AGENTS.md"));
});
