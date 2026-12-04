import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abstractResults, allText, buildReport, met, provenance, type Inline, type ReportData, type ReportDoc } from "./content";
import { loadReportData } from "./load";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SHA = "0123456789abcdef0123456789abcdef01234567";

/** The committed results, with no study, provisional labels and no login, as the report reads them. */
const base = (): ReportData => ({
  ...loadReportData(ROOT, { commit: { sha: SHA, ref: "HEAD" } }),
  study: null,
  verification: null,
  authorCheck: null,
  labels: {
    links: "provisional-ai-consensus",
    names: "provisional-ai-consensus",
    files: "provisional-ai-consensus",
    explanations: "provisional-ai-consensus",
  },
  grader: null,
});
const verified = (d: ReportData): ReportData => ({
  ...d,
  labels: { links: "author-verified", names: "author-verified", files: "author-verified", explanations: "author-verified" },
  verification: { name_pairs: { n: 99, author_correction_rate: 0.02 }, links: { n: 97, author_correction_rate: 0.05 } },
});
// shaped like eval/results/author_check.json after the author's blind sample; numbers exist only in this test
const checked = (d: ReportData): ReportData => ({
  ...d,
  labels: { ...d.labels, links: "ai-consensus-author-checked", names: "ai-consensus-author-checked", files: "ai-consensus-author-checked" },
  authorCheck: { n: 30, agrees: 27, p: 0.9, lo: 0.744, hi: 0.965, decided: 19, disagreements: 19 },
});
// shaped like eval/results/study.json; the numbers exist only inside this test
const condition = (median: number, correct: number, f1: number, sus: number) => ({
  tasks: 12,
  median_seconds: median,
  fully_correct: correct,
  mean_f1: f1,
  mean_sus: sus,
  sus_n: 4,
});
const withStudy = (d: ReportData): ReportData => ({
  ...d,
  study: { participants: 4, shadowgraph: condition(95.4, 0.75, 0.9, 77.5), spreadsheet: condition(241, 0.5, 0.7, 55) },
});

const text = (d: ReportData) => allText(buildReport(d));
const links = (doc: ReportDoc): { link: string; url: string }[] => {
  const out: { link: string; url: string }[] = [];
  const visit = (r: Inline) => {
    if (typeof r !== "string" && "url" in r) out.push(r);
  };
  for (const s of doc.sections)
    for (const b of s.blocks) {
      if (b.kind === "p") b.runs.forEach(visit);
      if (b.kind === "bullets") b.items.flat().forEach(visit);
    }
  return out;
};
const tableRow = (doc: ReportDoc, caption: string, label: string) => {
  const t = doc.sections.flatMap((s) => s.blocks).find((b) => b.kind === "table" && b.caption.startsWith(caption));
  if (t?.kind !== "table") throw new Error(`no table ${caption}`);
  const row = t.rows.find((r) => r[0]!.startsWith(label));
  if (!row) throw new Error(`no row ${label}`);
  return row;
};

describe("report content from the committed results", () => {
  it("follows the brief's structure", () => {
    const doc = buildReport(base());
    expect(doc.title).toBe("Shadowgraph: Finding Hidden Connections Between Files from Their Metadata");
    expect(doc.sections.map((s) => s.title)).toEqual([
      "1. Motivation and objectives",
      "2. Architecture and implementation",
      "3. Testing, evaluation and results",
      "4. Deliverables, setup and use",
      "5. Conclusion",
    ]);
    expect(doc.appendices[0]!.title).toMatch(/^Appendix A\./);
  });

  it.each([
    ["committed results", base],
    ["verified labels and a study", () => withStudy(verified(base()))],
  ])("never prints a missing value (%s)", (_, make) => {
    const t = text(make());
    for (const bad of ["undefined", "NaN", "Infinity", "[object Object]", "null"]) expect(t).not.toContain(bad);
  });

  it("reports misses as not met", () => {
    const doc = buildReport(base());
    // committed result: identity v1 did not beat the rule baseline
    expect(tableRow(doc, "Table 1.", "… beats the rule baseline")[3]).toBe("not met");
    const worse = base();
    worse.metrics = { ...worse.metrics, "extraction.parse_rate": 0.5 };
    expect(tableRow(buildReport(worse), "Table 1.", "Files parsed")[3]).toBe("not met");
    expect(abstractResults(worse)).toMatch(/while extraction \(50\.0%\) did not/);
  });
});

describe("label provenance", () => {
  it("says plainly when no person has checked the AI-consensus labels, and never 'pending'", () => {
    const t = text(base());
    expect(provenance(base())).toMatchObject({ verified: false, checked: false });
    expect(t).toContain("AI-consensus labels, not checked by a person");
    expect(t).toContain("which no person has checked");
    expect(t).not.toContain("verified item by item");
    expect(t).not.toMatch(/pending author verification/);
  });

  it("describes the author's blind spot-check with its agreement and interval", () => {
    const c = checked(base());
    expect(provenance(c)).toMatchObject({ verified: false, checked: true, short: "AI-consensus labels with a blind author spot-check" });
    const t = text(c);
    expect(t).toContain(
      "without seeing their labels, the author then labelled all 19 items they disagreed on and a random sample of 30 items they agreed on, matching the AI consensus on 27 of 30 (90% [74%, 97%]); explanation ratings remain AI consensus",
    );
    expect(t).not.toContain("author-verified labels");
    expect(t).not.toContain("which no person has checked");
  });

  it("does not claim a spot-check without its results, nor when all labels are verified", () => {
    expect(provenance({ ...checked(base()), authorCheck: null }).checked).toBe(false);
    expect(provenance(verified(checked(base())))).toMatchObject({ verified: true, checked: false });
  });

  it("says author-verified only when every label set is verified", () => {
    const v = verified(base());
    expect(text(v)).toContain("verified item by item by the author, who changed name pairs 2.0%, links 5.0%");
    const mixed = { ...v, labels: { ...v.labels, links: "provisional-ai-consensus" as const } };
    expect(provenance(mixed).verified).toBe(false);
    expect(text(mixed)).not.toContain("author-verified labels");
  });
});

describe("user study", () => {
  const withParticipants = (n: number) => (d: ReportData): ReportData => ({
    ...withStudy(d),
    study: { ...withStudy(d).study!, participants: n },
  });

  it("says plainly when no real participant took part, never 'pending'", () => {
    const t = text(base());
    expect(t).toContain(
      "Usefulness. No real participants could be recruited before the deadline, so the planned study (3–5 people, Shadowgraph against a spreadsheet of the same metadata) was replaced by AI personas (below). This is weaker evidence, and no human result is claimed.",
    );
    expect(t).toContain("usefulness was assessed with AI personas only");
    expect(t).toContain("Usefulness was assessed with AI personas only, as no real participants were available.");
    expect(t).not.toMatch(/pending/);
    expect(t).not.toMatch(/User study \(n = /);
  });

  it("reports a few real participants as indicative and names the shortfall", () => {
    const one = text(withParticipants(1)(base()));
    expect(one).toContain("User study (n = 1 real participant, indicative only; the proposal planned 3–5).");
    expect(one).toContain("The user study had 1 participant instead of 3–5; AI personas complement it.");
    expect(one).toContain("and a small user study (n = 1)");
    const two = text(withParticipants(2)(base()));
    expect(two).toContain("User study (n = 2 real participants, indicative only; the proposal planned 3–5).");
  });

  it("reports the planned study descriptively", () => {
    const t = text(withStudy(base()));
    expect(t).toContain("User study (n = 4 real participants, indicative only).");
    expect(t).toContain("the median task time was 95 s against 241 s with the spreadsheet");
    expect(t).toContain("descriptive results, not significance tests");
    expect(t).toContain("and a small user study (n = 4)");
    expect(t).not.toContain("planned 3–5");
    expect(t).not.toMatch(/pending/);
  });

  it("keeps simulated users labelled as not human data and reports the spreadsheet comparison in full", () => {
    const doc = buildReport(withStudy(base()));
    const t = allText(doc);
    expect(t).toContain("Simulated users (agent personas, not human data).");
    expect(doc.appendices.some((a) => a.title.includes("Simulated users (agent personas, not human data)"))).toBe(true);
    // committed rounds 1–2: spreadsheet median 5 s against 8 and 10 s; round 1 fully correct 100% against 71%
    expect(t).toContain("personas were faster with the spreadsheet (median 5 s against 8–10 s)");
    expect(t).toContain("in round 1 more often fully correct (100% against 71%)");
    expect(t).toContain("an agent reads a whole sheet at once, so this says little about people");
    const d1 = doc.appendices.flatMap((a) => a.blocks).find((b) => b.kind === "table" && b.caption.startsWith("Table D1"));
    expect(d1?.kind === "table" && d1.header).toEqual(["Round", "Personas", "Tasks per tool", "Fully correct (Shadowgraph / sheet)", "Median s (Shadowgraph / sheet)"]);
    expect(d1?.kind === "table" && d1.rows[0]).toEqual(["Round 1", "8", "24", "71% / 100%", "8 / 5"]);
  });
});

describe("deliverables", () => {
  it("never contains a login without --submission", () => {
    const t = text(base());
    // the setup commands may name the read-only role's password command, but no login is ever printed
    expect(t).not.toMatch(/Grader login: user/);
    expect(t).not.toMatch(/, password \S/);
    expect(t).toContain("Grader login: given in the submitted PDF only, never in the repository");
  });

  it("adds the login only to the submission copy", () => {
    const t = text({ ...base(), grader: { user: "grader", password: "s3cret-for-test" } });
    expect(t).toContain("Grader login: user grader, password s3cret-for-test");
  });

  it("links the exact commit and names a release only for a version tag", () => {
    const head = buildReport(base());
    expect(links(head)).toContainEqual({ link: SHA, url: `https://github.com/copsman/mbzuai-Shadowgraph/tree/${SHA}` });
    expect(links(head).map((l) => l.url)).toContain("https://github.com/copsman/mbzuai-Shadowgraph");
    expect(allText(head)).toContain("Submitted version: commit ");
    expect(allText(head)).not.toContain("release HEAD");
    const tagged = text({ ...base(), commit: { sha: SHA, ref: "v1.2.1" } });
    expect(tagged).toContain("Submitted version: release v1.2.1, commit ");
  });
});

describe("abstract results sentence", () => {
  const decisions = (d: ReportData, v: { idAcc: number; idBeats: boolean; catAcc: number; catBeats: boolean }) => ({
    ...d,
    metrics: {
      ...d.metrics,
      "identity.jev.accuracy": v.idAcc,
      "identity.jev.beats_baseline": v.idBeats,
      "category.jev.accuracy": v.catAcc,
      "category.jev.beats_baseline": v.catBeats,
    },
  });

  it("says the decisions met their criteria only when all four hold", () => {
    expect(abstractResults(decisions(base(), { idAcc: 0.9, idBeats: true, catAcc: 0.9, catBeats: true }))).toContain(
      "The identity and category decisions met their accuracy targets and beat rule baselines.",
    );
  });

  it("names only the criteria that were missed", () => {
    const accOnly = abstractResults(decisions(base(), { idAcc: 0.9, idBeats: true, catAcc: 0.5, catBeats: true }));
    expect(accOnly).toContain("Category accuracy missed its target.");
    expect(accOnly).not.toContain("did not beat");
    const both = abstractResults(decisions(base(), { idAcc: 0.9, idBeats: false, catAcc: 0.5, catBeats: false }));
    expect(both).toContain("Identity and category decisions did not beat simple rule baselines, and category accuracy missed its target.");
  });
});

describe("met", () => {
  const d = (metrics: ReportData["metrics"], thresholds: ReportData["thresholds"]) => ({ ...base(), metrics, thresholds });
  it("applies min, max and equals, and is null for a missing metric", () => {
    expect(met(d({ a: 0.8 }, { a: { min: 0.8, source: "t" } }), "a")).toBe(true);
    expect(met(d({ a: 0.79 }, { a: { min: 0.8, source: "t" } }), "a")).toBe(false);
    expect(met(d({ a: 600 }, { a: { max: 500, source: "t" } }), "a")).toBe(false);
    expect(met(d({ a: true }, { a: { equals: true, source: "t" } }), "a")).toBe(true);
    expect(met(d({}, { a: { min: 0.8, source: "t" } }), "a")).toBeNull();
  });
});

describe("evaluation framing (blind-grader findings)", () => {
  const t = () => text(base());

  it("states the identity class balance and leads with F1", () => {
    expect(t()).toContain(
      "Only 7 of 99 test pairs are the same person, so always answering “different” would also score 92.9%; on F1 for “same”, v2 reached 0.67 against 0.56 for the baseline.",
    );
  });

  it("does not claim each test sample was used once, and says how the identity sample was reused", () => {
    expect(t()).not.toContain("each test sample was used once");
    expect(t()).toContain("the identity test sample was scored twice, for v1 and for v2, which was designed after v1's errors there");
  });

  it("reports the post-hoc checker fix and the template preference", () => {
    expect(t()).toContain("fixing them post hoc also raised the Table 1 summary and explanation rates to 100%");
    expect(t()).toContain("AI raters preferred the template to GPT's edge explanations (24 to 0, 4 ties)");
  });

  it("makes no calibration claim the results contradict, and qualifies label-based numbers", () => {
    expect(t()).not.toContain("value lies in calibrated judgments");
    expect(t()).toMatch(/Against criteria committed before any evaluation \(on AI-consensus labels\)/);
    expect(t()).toMatch(/of sampled links are valid \(AI-consensus labels\)/);
  });

  it("describes the graph libraries accurately", () => {
    expect(t()).not.toContain("Sigma.js replaced Cytoscape.js");
    expect(t()).toContain("Cytoscape.js still draws the small graph on each page");
  });

  it("points to the README and lists every setup step", () => {
    expect(t()).toContain("full commands, configuration and data access are in the README");
    expect(t()).toContain("cp .env.example .env && corepack enable && pnpm install --frozen-lockfile");
    expect(t()).toContain("docker compose up -d && pnpm db:migrate && pnpm sg db:readonly-password");
  });
});
