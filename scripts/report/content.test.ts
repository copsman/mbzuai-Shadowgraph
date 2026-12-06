import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abstractResults, allText, buildReport, ci, confirmText, heldoutText, met, PROTOCOL_MINUTES, provenance, shortSessions, type Inline, type ReportData, type ReportDoc } from "./content";
import { submissionAccess } from "./access";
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

  it("reports the verification counts, the earlier blind check, the NL-to-SQL gold check and what stays AI consensus", () => {
    // shaped like eval/results/annotation_verification.json and nl2sql_gold_verification.json; numbers exist only here
    const d: ReportData = {
      ...base(),
      labels: { links: "author-verified", names: "author-verified", files: "author-verified", explanations: "provisional-ai-consensus", confirm: "provisional-ai-consensus" },
      verification: {
        links: { n: 100, agreed: 97, author_changed_agreed_label: 0, disagreements_resolved: 3, author_correction_rate: 0 },
        files: { n: 200, agreed: 185, author_changed_agreed_label: 3, disagreements_resolved: 15, author_correction_rate: 3 / 185 },
      },
      authorCheck: { n: 30, agrees: 28, p: 28 / 30, lo: 0.787, hi: 0.982, decided: 19, disagreements: 19 },
      nl2sqlGold: { n: 30, confirmed: 29, corrected: ["H10"] },
    };
    const p = provenance(d);
    expect(p).toMatchObject({ verified: true, checked: false, short: "author-verified labels" });
    expect(p.phrase).toContain(
      "and verified item by item by the author, who changed 3 of 282 agreed labels and decided all 18 disagreements; a blind check of 30 random agreed items, labelled first, matched the AI consensus on 28 (93% [79%, 98%]); the author confirmed 29 of 30 NL-to-SQL gold queries and corrected one; the explanation ratings and the fresh identity sample remain AI consensus",
    );
    const t = text(d);
    expect(t).toContain("two AI annotators, then every label verified by the author (plus a blind spot-check)");
    expect(t).toContain("labels were pre-annotated by AI and then verified by the author, identity v2 followed v1");
    expect(t).not.toContain("which no person has checked");
    expect(t).not.toContain("a blind author spot-check is prepared");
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
      "Usefulness. No real participants could be recruited before the deadline, so AI personas replaced the planned study (3–5 people, Shadowgraph against a spreadsheet of the same metadata); this is weaker evidence.",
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
    expect(t).toContain("User study (n = 4 real participants, descriptive).");
    expect(t).not.toContain("participants, as planned");
    expect(t).toContain("Each did three tasks per tool (counterbalanced).");
    expect(t).toContain("the median task time was 95 s vs 241 s.");
    expect(t).toContain("They found usability defects, since fixed, and were faster with the spreadsheet (Tables D1–D2).");
    expect(t).toContain("and a user study (n = 4)");
    expect(t).toContain("In the user study (n = 4), 75% of answers were fully correct with Shadowgraph against 50% with a spreadsheet.");
    expect(t).toContain("Next: a larger user study");
    expect(t).not.toContain("planned 3–5");
    expect(t).not.toMatch(/pending/);
  });

  it("says how often participants gave up, when the results count it", () => {
    const d = withStudy(base());
    const t = text({
      ...d,
      study: { ...d.study!, shadowgraph: { ...d.study!.shadowgraph, gave_up: 0 }, spreadsheet: { ...d.study!.spreadsheet, gave_up: 4 } },
    });
    expect(t).toContain("95 s vs 241 s, and spreadsheet users gave up on 4 of 12 tasks (0 with Shadowgraph).");
  });

  it("puts the weighted link rate and the held-out NL-to-SQL accuracy next to the headline rows of Table 1, marked post-hoc", () => {
    const d = base();
    const t1 = buildReport(d).sections.flatMap((s) => s.blocks).find((b) => b.kind === "table" && b.caption.startsWith("Table 1"));
    if (t1?.kind !== "table") throw new Error("no Table 1");
    const at = (label: string) => t1.rows.findIndex((r) => r[0]!.startsWith(label));
    const links = at("Links judged valid");
    expect(t1.rows[links + 1]).toEqual(["… weighted by each rule's share of edges", ci(d.links.weighted), "≥ 80%", "post-hoc"]);
    const nl = at("NL-to-SQL execution accuracy");
    expect(t1.rows[nl + 1]).toEqual(["… with held-out prompt examples", ci(d.nl2sql.heldout!), "≥ 70%", "post-hoc"]);
    expect(t1.caption).toContain("post-hoc rows added later");
  });

  it("states how the sessions deviated from the protocol, from the logged timing (v1.3.1 blind review)", () => {
    const d = withStudy(base());
    const timed = (max: number, notes: boolean): ReportData => ({
      ...d,
      study: {
        ...d.study!,
        spreadsheet: { ...d.study!.spreadsheet, gave_up: 4 },
        shadowgraph: { ...d.study!.shadowgraph, gave_up: 0 },
        timing: { session_minutes: { min: 5.4, max }, give_up_seconds: { spreadsheet: { n: 4, median: 6.7 }, shadowgraph: { n: 0, median: null } } },
        debrief_notes: notes,
      },
    });
    const short = text(timed(9.8, false));
    expect(short).toContain("spreadsheet users gave up on 4 of 12 tasks after a median of 7 s (0 with Shadowgraph).");
    expect(short).toContain("Sessions were shorter than the protocol (5–10 min, not 25; no debrief notes), which likely favours Shadowgraph.");
    expect(short).toContain("In the user study (n = 4, short sessions), ");
    expect(short).toContain("4 real participants, in sessions shorter than the written protocol");
    expect(text(timed(9.8, true))).toContain("(5–10 min, not 25), which");
    // sessions as long as the protocol plans: no deviation sentence
    const full = text(timed(PROTOCOL_MINUTES, true));
    expect(full).not.toContain("Sessions were shorter");
    expect(full).not.toContain("short sessions");
    expect(shortSessions(timed(PROTOCOL_MINUTES, true))).toBeNull();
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
    expect(t).toContain("Grader login and full-access credentials: in the submitted PDF only (Appendix G)");
    expect(buildReport(base()).appendices.map((a) => a.title)).not.toContain(expect.stringContaining("Appendix G"));
  });

  it("adds the login only to the submission copy", () => {
    const t = text({ ...base(), grader: { user: "grader", password: "s3cret-for-test" } });
    expect(t).toContain("Grader login: user grader, password s3cret-for-test");
  });

  it("gives the submission copy a credentials appendix that says why, how and until when", () => {
    // made-up values; the real ones come from .data/secrets.env and the environment at build time
    const access = submissionAccess(
      {
        SG_APP_PASSWORD: "app-pw-123",
        SG_READONLY_PASSWORD: "ro-pw-123",
        STUDY_PASSWORD: "study-pw-123",
        OPENAI_API_KEY: "sk-test-123",
        JEV_API_KEY: "jev-test-123",
        SUPABASE_POOLER_HOST: "aws-9-eu-central-1.pooler.supabase.com",
      },
      { projectRef: "ref", validUntil: "5 January 2027", openaiModel: "gpt-x", jevModel: "jev-y" },
    );
    const doc = buildReport({ ...base(), grader: { user: "grader", password: "s3cret-for-test" }, access });
    const t = allText(doc);
    expect(t).toContain("Full access from your own computer: Appendix G (valid until 5 January 2027)");
    const g = doc.appendices.at(-1)!;
    expect(g.title).toBe("Appendix G. Credentials for full access (submitted copy only)");
    const gt = allText({ ...doc, sections: [], appendices: [g] });
    expect(gt).toContain("so that the examiner can get full access to the project from their own computer");
    expect(gt).toContain("They are valid for one month, until 5 January 2027");
    expect(gt).toContain("Study account (the /study page): user study, password study-pw-123");
    expect(gt).toContain("DATABASE_URL=postgresql://sg_app.ref:app-pw-123@aws-9-eu-central-1.pooler.supabase.com:6543/postgres");
    expect(gt).toContain("OPENAI_API_KEY=sk-test-123");
    expect(gt).toContain("JEV_API_KEY=jev-test-123");
    expect(gt).not.toContain("IPv6"); // the shared pooler serves IPv4
    // Appendix G comes after Appendix A, so it never counts toward the 4 main pages
    expect(doc.appendices.map((a) => a.title.slice(0, 10))).toEqual(["Appendix A", "Appendix B", "Appendix C", "Appendix D", "Appendix E", "Appendix F", "Appendix G"]);
  });

  it("says the dedicated pooler needs IPv6 and gives the shared pooler's lines for IPv4 networks", () => {
    const keys = {
      SG_APP_PASSWORD: "app-pw-123",
      SG_READONLY_PASSWORD: "ro-pw-123",
      STUDY_PASSWORD: "study-pw-123",
      OPENAI_API_KEY: "sk-test-123",
      JEV_API_KEY: "jev-test-123",
      SUPABASE_POOLER_HOST: "db.ref.supabase.co",
    };
    const o = { projectRef: "ref", validUntil: "5 January 2027", openaiModel: "gpt-x", jevModel: "jev-y" };
    const g = (access: ReturnType<typeof submissionAccess>) =>
      allText({ ...buildReport({ ...base(), grader: { user: "grader", password: "s3cret-for-test" }, access }), sections: [] });
    const ipv6 = g(submissionAccess(keys, o));
    expect(ipv6).toContain("DATABASE_URL=postgresql://sg_app:app-pw-123@db.ref.supabase.co:6543/postgres");
    expect(ipv6).toContain("which Supabase serves over IPv6 only. The computer therefore needs an IPv6 connection.");
    const both = g(submissionAccess({ ...keys, SUPABASE_SHARED_POOLER_HOST: "aws-1-eu-central-1.pooler.supabase.com" }, o));
    expect(both).toContain("On a network without IPv6, use these two lines instead (the shared pooler, over IPv4):");
    expect(both).toContain("DATABASE_URL_READONLY=postgresql://sg_readonly.ref:ro-pw-123@aws-1-eu-central-1.pooler.supabase.com:6543/postgres");
  });

  it("links the exact commit and names a release only for a version tag", () => {
    const head = buildReport(base());
    expect(links(head)).toContainEqual({ link: SHA, url: `https://github.com/copsman/mbzuai-Shadowgraph/tree/${SHA}` });
    expect(links(head).map((l) => l.url)).toContain("https://github.com/copsman/mbzuai-Shadowgraph");
    expect(allText(head)).toContain("Submitted version: commit ");
    expect(allText(head)).not.toContain("release HEAD");
    const tagged = text({ ...base(), commit: { sha: SHA, ref: "v1.3.0" } });
    expect(tagged).toContain("Submitted version: v1.3.0, commit ");
    expect(tagged).not.toContain("release v1.3.0");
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
    expect(both).toContain("Identity and category decisions did not beat the rule baselines, and category accuracy missed its target.");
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
      "Only 9 of 100 test pairs are the same person, so always answering “different” would also score 91.0%; on F1 for “same”, v2 reached 0.67 against 0.57 for the baseline.",
    );
  });

  it("does not claim each test sample was used once, and says how the identity sample was reused", () => {
    expect(t()).not.toContain("each test sample was used once");
    expect(t()).toContain("The identity test sample was scored twice: for v1, and for v2, which was designed after v1's errors there");
  });

  it("reports the post-hoc checker fix and the template preference", () => {
    expect(t()).toContain("Fixing two grounding-checker defects found by the first run also raised Table 1's grounding rates to 100%");
    expect(t()).toContain("AI raters preferred the template to GPT's edge explanations (24 to 0, 4 ties)");
  });

  it("makes no calibration claim the results contradict, and qualifies label-based numbers", () => {
    expect(t()).not.toContain("value lies in calibrated judgments");
    expect(t()).toMatch(/Against criteria committed before any evaluation \(on AI-consensus labels\)/);
    expect(t()).toMatch(/of sampled links are valid \(AI-consensus labels\)/);
  });

  it("describes the graph libraries accurately", () => {
    expect(t()).not.toContain("Sigma.js replaced Cytoscape.js");
    expect(t()).toContain("Sigma.js (WebGL) for the workspace; Cytoscape.js for the small page graphs");
  });

  it("points to the README and lists every setup step", () => {
    expect(t()).toContain("Full commands are in the README");
    expect(t()).toContain("cp .env.example .env && corepack enable && pnpm install --frozen-lockfile");
    expect(t()).toContain("docker compose up -d --wait && pnpm db:migrate");
    expect(t()).toContain("pnpm sg db:readonly-password");
    // no command line may be wider than the text column at 10 pt monospace (about 75 characters)
    const code = buildReport(base()).sections.flatMap((s) => s.blocks).flatMap((b) => (b.kind === "code" ? b.lines : []));
    expect(code.length).toBeGreaterThan(0);
    for (const line of code) expect(line.length).toBeLessThanOrEqual(75);
    expect(t()).toContain("only Ask questions that were not recorded need an OpenAI key");
  });
});

describe("rigor fixes (second blind-grader round)", () => {
  const doc = () => buildReport(base());
  const t = () => allText(doc());
  const tables = (d: ReportDoc) => [...d.sections, ...d.appendices].flatMap((s) => s.blocks).filter((b) => b.kind === "table");
  const table = (d: ReportDoc, prefix: string) => {
    const found = tables(d).find((b) => b.kind === "table" && b.caption.startsWith(prefix));
    if (found?.kind !== "table") throw new Error(`no ${prefix}`);
    return found;
  };

  it("discloses the few-shot overlap with numbers from the committed overlap file", () => {
    const d = base();
    expect(d.nl2sql.overlapping).toBe(8);
    expect(d.nl2sql.clean.n).toBe(d.nl2sql.n - d.nl2sql.overlapping);
    expect(t()).toContain(`${d.nl2sql.overlapping} of the ${d.nl2sql.n} test questions closely match a prompt example (found after the results)`);
    const a4 = table(doc(), "Table A4");
    expect(a4.header).toContain(`Without overlap (${d.nl2sql.clean.n})`);
    expect(a4.rows.find((r) => r[0] === "few-shot+retry")?.[2]).toBe(`${(d.nl2sql.clean.p * 100).toFixed(1)}%`);
    expect(a4.rows.find((r) => r[0] === "zero-shot")?.[2]).toBe(`${(d.nl2sql.cleanZeroShot.p * 100).toFixed(1)}%`);
  });

  it("reports the held-out examples on all questions, from the committed overlap file (post-hoc)", () => {
    const d = base();
    const h = d.nl2sql.heldout!;
    expect(h.config).toBe("held-out few-shot+retry");
    expect(h.n).toBe(d.nl2sql.n);
    expect(h.k).toBe(Math.round(d.nl2sql.configs["held-out few-shot+retry"]!.accuracy * d.nl2sql.n));
    expect(t()).toContain(heldoutText(d));
    expect(heldoutText(d)).toContain(`With eight new examples that overlap none, accuracy is ${ci(h)}`);
    expect(t()).toContain("with held-out prompt examples");
    const row = table(doc(), "Table A4").rows.find((r) => r[0] === "held-out few-shot+retry");
    expect(row?.[1]).toBe(`${(h.p * 100).toFixed(1)}%`);
    expect(row?.[2]).not.toBe("—");
  });

  it("words the held-out result for every outcome", () => {
    const d = base();
    const h = d.nl2sql.heldout!;
    const k0 = Math.round(d.nl2sql.configs["zero-shot"]!.accuracy * d.nl2sql.n);
    const at = (k: number, accuracy: number): ReportData => ({
      ...d,
      metrics: { ...d.metrics, "nl2sql.heldout.execution_accuracy": accuracy },
      nl2sql: { ...d.nl2sql, heldout: { ...h, k, p: k / h.n } },
    });
    const kMain = Math.round(d.nl2sql.accuracy.p * d.nl2sql.n);
    expect(heldoutText(at(k0, 0.8))).toContain("the same as without examples, so the gain came from the overlap; the ≥ 70% target is still met");
    expect(heldoutText(at(k0 + 1, 0.9))).toMatch(/against [\d.]+% without examples \(McNemar p = [\d.]+\), so part of the gain came from the overlap; the ≥ 70% target is still met/);
    expect(heldoutText(at(kMain, 0.9))).not.toContain("came from the overlap");
    expect(heldoutText(at(k0 - 5, 0.5))).toContain("the ≥ 70% target is missed");
    const none = heldoutText({ ...d, nl2sql: { ...d.nl2sql, heldout: null } });
    expect(none).toBe(`On the other ${d.nl2sql.clean.n}, accuracy is ${ci(d.nl2sql.clean)} with examples and ${(d.nl2sql.cleanZeroShot.p * 100).toFixed(1)}% without, so most of the gain came from the overlap; the target is still met (Table A4).`);
  });

  it("reports the weighted link estimate next to the stratified one", () => {
    const d = base();
    expect(d.links.byRule.reduce((s, r) => s + r.population, 0)).toBe(d.links.populationTotal);
    expect(t()).toContain("so Table 1 also weights each rule by its share of edges; that interval includes 80% (Table A6)");
    expect(table(doc(), "Table 1").rows.find((r) => r[0]!.startsWith("… weighted"))?.[1]).toBe(ci(d.links.weighted));
    const above: ReportData = { ...d, links: { ...d.links, weighted: { ...d.links.weighted, p: 0.9, lo: 0.82, hi: 0.95 } } };
    expect(text(above)).toContain("that interval lies above 80% (Table A6)");
    const a6 = table(doc(), "Table A6");
    expect(a6.rows).toHaveLength(d.links.byRule.length + 1);
    expect(a6.rows.at(-1)).toEqual(["Unweighted / weighted", "", String(d.links.n), `${ci(d.links.overall)} / ${ci(d.links.weighted)}`]);
  });

  it("gives intervals for the identity and category accuracies in Table 1", () => {
    const d = base();
    const rows = table(doc(), "Table 1").rows.map((r) => r.join(" | "));
    expect(rows.some((r) => r.includes(ci(d.accuracyCi.identity)))).toBe(true);
    expect(rows.some((r) => r.includes(ci(d.accuracyCi.category)))).toBe(true);
    expect(d.accuracyCi.identity.lo).toBeLessThan(d.identity.jev.accuracy);
    expect(d.accuracyCi.identity.hi).toBeGreaterThan(d.identity.jev.accuracy);
  });

  it("states that the round-4 prompt changed, so the usability gain is not attributed to the fix alone", () => {
    expect(t()).toContain("round 4's prompt also asked them to try a tool made for the task, so the gain is not the fix's alone");
    expect(t()).toContain("“where the app offers a tool made for the task, try to use it”");
  });

  it("uses one name per feature in the simulated-user table", () => {
    const names = new Set(table(doc(), "Table D2").rows.map((r) => r[1]));
    expect([...names].sort()).toEqual(["Ask", "Path in link analysis", "Trace a leaked document", "Who wrote this?"]);
  });

  it("lists every change from the proposal with a reason in Appendix F", () => {
    const f1 = table(doc(), "Table F1");
    expect(f1.header).toEqual(["Proposal", "Delivered", "Reason"]);
    expect(f1.rows.length).toBeGreaterThanOrEqual(12);
    for (const r of f1.rows) expect(r.every((c) => c.trim().length > 0)).toBe(true);
    expect(f1.rows.map((r) => r[0])).toEqual(expect.arrayContaining(["Supabase Auth", "User study with 3–5 people", "Hand-labelled evaluation sets", "20,000 Govdocs1 files"]));
    expect(t()).toContain("(all in Table F1, with reasons)");
  });

  it("justifies Jev as the default and names the alternative", () => {
    expect(t()).toContain("Jev stays the default although it did not beat the rule baselines on accuracy");
    expect(t()).toContain("The main alternative is a rules-first hybrid.");
  });

  it("does not claim a benefit to people without a study", () => {
    expect(t()).toContain("Whether it helps people more than a spreadsheet is not shown: no human study ran, and AI personas did better with the spreadsheet.");
    expect(text(withStudy(base()))).not.toContain("no human study ran");
  });

  it("numbers tables in the order they are cited and cites every main table and figure in the text", () => {
    const captions = tables(doc()).map((b) => (b.kind === "table" ? b.caption.split(".")[0]! : ""));
    expect(captions).toEqual(["Table 1", "Table 2", "Table A1", "Table A2", "Table A3", "Table A4", "Table A5", "Table A6", "Table A7", "Table B1", "Table D1", "Table D2", "Table F1"]);
    const body = doc().sections.flatMap((s) => s.blocks).flatMap((b) => (b.kind === "p" ? b.runs : b.kind === "bullets" ? b.items.flat() : []));
    const prose = body.map((r) => (typeof r === "string" ? r : "b" in r ? r.b : "i" in r ? r.i : "code" in r ? r.code : r.link)).join(" ");
    for (const ref of ["Figure 1", "Table 1", "Table 2", "Table A1", "Table B1", "Appendix E"]) expect(prose).toContain(ref);
    expect(doc().sections.flatMap((s) => s.blocks).some((b) => b.kind === "p" && b.runs.some((r) => typeof r !== "string" && "b" in r && r.b.startsWith("Development process")))).toBe(false);
  });
});

describe("identity v2 on a fresh sample (post-hoc)", () => {
  it("reports the committed fresh-sample result next to the original test result", () => {
    const d = base();
    const c = d.identityConfirm!;
    expect(c.n).toBe(100);
    expect(c.v2.lo).toBeLessThan(c.v2.accuracy);
    const t = text(d);
    expect(t).toContain(`On a fresh post-hoc sample (n = ${c.n}), v2 reached ${ci({ p: c.v2.accuracy, lo: c.v2.lo, hi: c.v2.hi })}`);
    expect(t).not.toContain("NaN");
  });

  it("says nothing about a fresh sample until it has run", () => {
    const d = { ...base(), identityConfirm: null };
    expect(confirmText(d)).toBe("");
    expect(text(d)).not.toContain("fresh post-hoc sample");
  });

  it("adds the fresh-sample rows to Table A2 without an ECE it did not compute", () => {
    const a2 = buildReport(base()).appendices.flatMap((a) => a.blocks).find((b) => b.kind === "table" && b.caption.startsWith("Table A2"));
    if (a2?.kind !== "table") throw new Error("no Table A2");
    const fresh = a2.rows.filter((r) => r[0]!.includes("fresh sample"));
    expect(fresh.map((r) => r[0])).toEqual(["Jev v2, fresh sample (n = 100)", "Jev v1, fresh sample (n = 100)", "Rule baseline, fresh sample (n = 100)"]);
    for (const r of fresh) expect(r[3]).toBe("—");
    expect(a2.caption).toContain("and on the post-hoc fresh sample");
  });

  it("names the fresh sample's own label source in the Table A2 caption (third blind review)", () => {
    const caption = (d: ReportData) => {
      const a2 = buildReport(d).appendices.flatMap((a) => a.blocks).find((b) => b.kind === "table" && b.caption.startsWith("Table A2"));
      if (a2?.kind !== "table") throw new Error("no Table A2");
      return a2.caption;
    };
    const verifiedTest: ReportData = {
      ...base(),
      labels: { links: "author-verified", names: "author-verified", files: "author-verified", explanations: "provisional-ai-consensus", confirm: "provisional-ai-consensus" },
    };
    expect(caption(verifiedTest)).toMatch(/^Table A2\. Identity decisions on the test sample \([^)]*\) and on the post-hoc fresh sample \(AI-consensus labels\)\./);
    const allVerified: ReportData = { ...verifiedTest, labels: { ...verifiedTest.labels, confirm: "author-verified" } };
    expect(caption(allVerified)).not.toContain("AI-consensus labels)");
  });
});

describe("third blind review: clarity", () => {
  it("defines ECE where it is first used and keeps the category case a sentence of its own", () => {
    const t = text(base());
    expect(t).toContain("For categories it has a higher macro-F1 than the rules (0.73 vs 0.59) and a lower expected calibration error (ECE 0.16 vs 0.28; Table A3). It is kept because its probabilities");
    expect(t.indexOf("expected calibration error")).toBeLessThan(t.indexOf("ECE"));
  });

  it("says what the edge count is compared with and counts eleven ADRs", () => {
    const t = text(base());
    expect(t).toMatch(/edges instead of the [\d,]+ file pairs that share a value/);
    expect(t).toContain("eleven decision records in docs/adr/");
  });

  it("scopes the direct time links to one device or software, as the link rule does", () => {
    // "files created within ten minutes link directly" read as any two files ten minutes apart
    expect(text(base())).toContain("files made within ten minutes on one device or software link directly");
  });

  it("names Ask once with its other names and lists the four investigations", () => {
    const t = text(base());
    expect(t).toContain("plain-English questions (Ask)");
    expect(t).toContain("Ask (NL-to-SQL) passes five layers");
    expect(t).toContain("Ask (NL-to-SQL). Few-shot prompting");
    expect(t).not.toContain("Question answering.");
    expect(t).toContain("The four investigations (leak trace, who wrote this, person footprint, tampering check)");
  });

  it("says the read-only role was tested with the validator bypassed", () => {
    expect(text(base())).toMatch(/the validator blocked (all|\d+ of) \d+ malicious SQL statements and, with it bypassed, the read-only role alone refused \d+/);
  });

  it("says when the title-only baseline beats the leak scorer at level C, and only then", () => {
    const d = base();
    const worse: ReportData = { ...d, leak: { ...d.leak, C: { ...d.leak.C, source_top5: { ...d.leak.C.source_top5, p: 0.82 }, baseline_top5: { ...d.leak.C.baseline_top5, p: 0.86 }, mcnemar_p: 0.625 } } };
    expect(text(worse)).toContain("and is ahead of the scorer at level C (86% vs 82%, p = 0.63)");
    const better: ReportData = { ...d, leak: { ...d.leak, C: { ...d.leak.C, source_top5: { ...d.leak.C.source_top5, p: 0.9 }, baseline_top5: { ...d.leak.C.baseline_top5, p: 0.86 } } } };
    expect(text(better)).not.toContain("ahead of the scorer at level C");
  });

  it("explains the grounding samples and the link-sample floor without overstating it", () => {
    const t = text(base());
    expect(t).toContain("As that fix followed their test outputs, graph summaries are reported on a fresh sample.");
    expect(t).not.toContain("at least 8");
    expect(t).toContain("a floor of 8");
  });

  it("says what the web app's role may write (migration 007), not that it only reads", () => {
    const t = text(base());
    expect(t).toContain("the web app reads it as sg_app, which writes only logs, cases, feedback and cached explanations");
    expect(t).not.toContain("reads it as sg_app, under row-level security");
  });

  it("cites Tables D1 and D2 in Appendix D", () => {
    expect(text(base())).toContain("Tables D1 and D2 summarize the four rounds.");
  });
});

describe("figure legibility (second blind review)", () => {
  const doc = () => buildReport(base());
  // UI text is 14 CSS px; screenshots are taken at a device scale of 2.
  const pngWidth = (rel: string) => readFileSync(path.join(ROOT, rel)).readUInt32BE(16);
  const figures = () =>
    doc()
      .appendices.flatMap((s) => s.blocks)
      .filter((b) => b.kind === "figure");

  it("prints the screenshot text at about 10 pt", () => {
    const shots = figures().filter((f) => f.kind === "figure" && f.path.startsWith("docs/screenshots/"));
    expect(shots).toHaveLength(3);
    for (const f of shots) {
      if (f.kind !== "figure") continue;
      const cssWidth = pngWidth(f.path) / 2;
      const pt = (14 / cssWidth) * (f.widthCm / 2.54) * 72;
      expect(pt, f.path).toBeGreaterThanOrEqual(10);
    }
  });

  it("cites the appendix screenshots in the appendix text", () => {
    const prose = doc()
      .appendices.flatMap((s) => s.blocks)
      .flatMap((b) => (b.kind === "p" ? b.runs : []))
      .map((r) => (typeof r === "string" ? r : "code" in r ? r.code : ""))
      .join(" ");
    expect(prose).toContain("Figures C1–C3");
  });

  it("lists the migrations that exist and keeps latency and cost apart in Table A5", () => {
    const table = (d: ReportDoc, prefix: string) => {
      const found = [...d.sections, ...d.appendices].flatMap((s) => s.blocks).find((b) => b.kind === "table" && b.caption.startsWith(prefix));
      if (found?.kind !== "table") throw new Error(`no ${prefix}`);
      return found;
    };
    const a1 = table(doc(), "Table A1");
    expect(a1.rows.find((r) => r[0] === "@sg/db")![1]).toMatch(/^migrations 001–007,/);
    const later: ReportData = { ...base(), migrations: ["001", "002", "008"] };
    expect(table(buildReport(later), "Table A1").rows.find((r) => r[0] === "@sg/db")![1]).toMatch(/^migrations 001–008,/);
    const a5 = table(doc(), "Table A5");
    expect(a5.header).toEqual(["Call", "p50", "p95"]);
    expect(a5.rows.some((r) => r[0]!.startsWith("Cost"))).toBe(false);
    expect(a5.caption).toMatch(/Cost per 1,000 calls: Jev \$\d+\.\d{3}, GPT-5\.4-mini \$\d+\.\d{3}\./);
  });

  it("names the two kinds of grounded text consistently and spells out SUS", () => {
    const t = text(withStudy(base()));
    expect(t).toContain("System Usability Scale scores");
    expect(t).toContain("a checked AI graph summary");
    expect(t).not.toMatch(/graph explanations/);
    expect(t).toContain("The link-analysis workspace (Sigma.js)");
  });
});
