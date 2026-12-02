import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  AUTHOR_WEIGHTS,
  authorEvidence,
  EvidenceBoard,
  LEAK_WEIGHTS,
  collaborators,
  fileTypeFromName,
  frequencyBaseline,
  gapMinutes,
  exifDateToIso,
  leakCaseFacts,
  leakTimeline,
  monthlyActivity,
  noisyOr,
  parseAppXml,
  parseCoreXml,
  parsePdfDate,
  rankAuthors,
  softwareMismatch,
  sourceEvidence,
  tamperingLeads,
  titleSimilarity,
  titleWords,
  traceLeak,
  type AuthoredFile,
  type CandidateFile,
  type PersonLink,
} from "../src/scenarios";

const file = (id: number, extra: Partial<CandidateFile> = {}): CandidateFile => ({
  id,
  file_name: `${id}.doc`,
  title: null,
  sha256: String(id).padStart(64, "0"),
  author: null,
  last_modified_by: null,
  company: null,
  software: null,
  created_at: null,
  ...extra,
});

describe("evidence scoring", () => {
  it("combines evidence with a noisy-OR in [0, 1]", () => {
    expect(noisyOr([])).toBe(0);
    expect(noisyOr([0.5, 0.5])).toBe(0.75);
    expect(noisyOr([1.4, -1])).toBe(1);
  });
  it("never lowers a score when evidence is added (property)", () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { maxLength: 8 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (ws, extra) => {
          expect(noisyOr([...ws, extra])).toBeGreaterThanOrEqual(noisyOr(ws));
          expect(noisyOr(ws)).toBeLessThanOrEqual(1);
        },
      ),
    );
  });
  it("counts the same kind of evidence about the same thing once, keeping the strongest", () => {
    const b = new EvidenceBoard<string>();
    b.add("a", "A", { kind: "x", weight: 0.2, text: "weak", ref: "f1" });
    b.add("a", "A", { kind: "x", weight: 0.6, text: "strong", ref: "f1" });
    b.add("a", "A", { kind: "x", weight: 0.3, text: "other file", ref: "f2" });
    b.add("b", "B", { kind: "y", weight: 0.9, text: "y" });
    const r = b.ranked();
    expect(r.map((x) => x.item)).toEqual(["B", "A"]);
    expect(r[1]!.evidence.map((e) => e.text)).toEqual(["strong", "other file"]);
    expect(r[1]!.score).toBe(noisyOr([0.6, 0.3]));
  });
  it("compares titles by significant words", () => {
    expect(titleWords("The FINAL Draft of the 2004 Water Quality Report")).toEqual([
      "water",
      "quality",
    ]);
    expect(titleSimilarity("Water Quality Report 2004", "water quality — draft")).toBe(1);
    expect(titleSimilarity("Water budget", "Fish survey")).toBe(0);
    expect(titleSimilarity(null, "x")).toBe(0);
    expect(gapMinutes("2004-01-01T00:00:00Z", "2004-01-01T00:30:00Z")).toBe(30);
    expect(gapMinutes(null, "2004-01-01")).toBeNull();
  });
});

describe("leaked-document trace", () => {
  const leak = {
    sha256: "f".repeat(64),
    title: "Annual Water Quality Report",
    author: "Smith, John",
    last_modified_by: "jdoe",
    company: "EPA",
    software: "Microsoft Word 10.0",
    created_at: "2004-03-01T10:00:00Z",
  };
  const exact = file(1, { sha256: "F".repeat(64), title: "Annual Water Quality Report" });
  const sameTitle = file(2, { title: "Water quality report (annual)", company: "EPA" });
  const session = file(3, { software: "Microsoft Word 10", created_at: "2004-03-01T10:06:00Z" });
  const unrelated = file(4, { title: "Fish survey", created_at: "1999-01-01T00:00:00Z" });

  it("finds an identical file first, then similar titles and the same work session", () => {
    expect(sourceEvidence(leak, exact)[0]).toMatchObject({
      kind: "identical_content",
      weight: LEAK_WEIGHTS.identical_content,
    });
    expect(sourceEvidence(leak, sameTitle).map((e) => e.kind)).toEqual([
      "same_title",
      "same_organization",
    ]);
    expect(sourceEvidence(leak, session).map((e) => e.kind)).toEqual([
      "same_work_session",
      "same_software",
    ]);
    expect(sourceEvidence(leak, unrelated)).toEqual([]);
    const r = traceLeak(leak, [unrelated, session, sameTitle, exact], []);
    expect(r.sources.map((s) => s.item.id)).toEqual([1, 2, 3]);
  });

  it("matches names however they are written", () => {
    const named = file(5, { author: "John Smith", last_modified_by: "JDOE" });
    expect(sourceEvidence(leak, named).map((e) => e.kind)).toEqual([
      "same_author_name",
      "same_editor_name",
    ]);
  });

  it("ranks the people behind the sources, author above editor, generic names excluded", () => {
    const people: PersonLink[] = [
      { file_id: 1, identity_id: 10, name: "Mary Major", role: "last_editor", generic: false },
      { file_id: 1, identity_id: 11, name: "John Smith", role: "author", generic: false },
      { file_id: 1, identity_id: 12, name: "Administrator", role: "author", generic: true },
      { file_id: 4, identity_id: 13, name: "Not a source", role: "author", generic: false },
    ];
    const r = traceLeak(leak, [exact, unrelated], people);
    expect(r.suspects.map((s) => s.item.name)).toEqual(["John Smith", "Mary Major"]);
    expect(r.suspects[1]!.score).toBeCloseTo(r.suspects[0]!.score * 0.8, 2);
    expect(r.suspects[0]!.evidence[0]!.text).toMatch(/author of “Annual Water Quality Report”/);
  });

  it("counts several sources by one person once (strongest), saying how many", () => {
    const copies = [exact, file(6, { sha256: "f".repeat(64) })];
    const people: PersonLink[] = copies.map((c) => ({
      file_id: c.id,
      identity_id: 11,
      name: "John Smith",
      role: "author",
      generic: false,
    }));
    const r = traceLeak(leak, copies, people);
    expect(r.suspects).toHaveLength(1);
    expect(r.suspects[0]!.score).toBe(r.sources[0]!.score);
    expect(r.suspects[0]!.evidence[0]!.text).toMatch(/author of 2 likely sources, strongest/);
  });

  it("builds summary facts from the top 5 sources and suspects with their evidence", () => {
    const people: PersonLink[] = [
      { file_id: exact.id, identity_id: 11, name: "John Smith", role: "author", generic: false },
    ];
    const r = traceLeak(leak, [exact], people);
    const f = leakCaseFacts("Budget plan", r);
    expect(f.scenario).toBe("leak");
    expect(f.subject).toBe("Budget plan");
    expect(f.leads[0]).toMatchObject({
      label: exact.title ?? exact.file_name,
      score: r.sources[0]!.score,
    });
    expect(f.leads[0]!.evidence).toEqual(r.sources[0]!.evidence.map((e) => e.text));
    expect(f.related[0]!.label).toBe("John Smith");
    expect(leakCaseFacts("x", { sources: [], suspects: [] })).toMatchObject({
      leads: [],
      related: [],
    });
  });

  it("says which file each piece of author evidence comes from (simulated users saw repeated, anonymous lines)", () => {
    const f: AuthoredFile = {
      file_id: 4,
      title: "Budget plan",
      company: "EPA",
      software: "word",
      created_at: null,
      identity_id: 1,
      name: "Ann",
      generic: false,
    };
    const texts = [
      ...authorEvidence({ software: "word" }, f).map((e) => e.text),
      ...authorEvidence({ company: "EPA" }, f).map((e) => e.text),
    ];
    expect(texts).toEqual([
      "same software “word” in “Budget plan”",
      "same organization “EPA” in “Budget plan”",
    ]);
  });

  it("breaks ties between people by name, not by identity id (ids change when the graph is rebuilt)", () => {
    const files: AuthoredFile[] = [
      {
        file_id: 1,
        title: "x",
        company: "EPA",
        software: "word",
        created_at: null,
        identity_id: 900,
        name: "Zoe Ray",
        generic: false,
      },
      {
        file_id: 2,
        title: "x",
        company: "EPA",
        software: "word",
        created_at: null,
        identity_id: 1000,
        name: "Abe Ito",
        generic: false,
      },
    ];
    const t = { company: "EPA", software: "word" };
    for (const ids of [
      [900, 1000],
      [1000, 900],
      [5, 40],
    ]) {
      const fs = files.map((f, i) => ({ ...f, identity_id: ids[i]! }));
      expect(rankAuthors(t, fs).map((l) => l.item.name)).toEqual(["Abe Ito", "Zoe Ray"]);
      expect(frequencyBaseline(t, fs).map((b) => b.name)).toEqual(["Abe Ito", "Zoe Ray"]);
    }
  });

  it("does not depend on the order candidate and people rows arrive in (property; CI replay regression)", () => {
    // two sources with equal scores and two people on them: a database may return rows in any order
    const a = file(21, {
      sha256: "1".repeat(64),
      title: "Annual Water Quality Report",
      company: "EPA",
    });
    const b = file(22, {
      sha256: "2".repeat(64),
      title: "Report: Annual Water Quality", // same words, so the same score, but a different label
      company: "EPA",
    });
    const c = file(23, { sha256: "3".repeat(64), title: "Water Quality", company: "EPA" });
    const people: PersonLink[] = [
      { file_id: 21, identity_id: 7, name: "Ann Lee", role: "author", generic: false },
      { file_id: 22, identity_id: 7, name: "Ann Lee", role: "author", generic: false },
      { file_id: 22, identity_id: 8, name: "Bo Diaz", role: "last_editor", generic: false },
      { file_id: 23, identity_id: 8, name: "Bo Diaz", role: "author", generic: false },
    ];
    const input = { title: "Annual Water Quality Report", company: "EPA" };
    const ref = JSON.stringify(traceLeak(input, [a, b, c], people));
    fc.assert(
      fc.property(
        fc.shuffledSubarray([a, b, c], { minLength: 3, maxLength: 3 }),
        fc.shuffledSubarray(people, { minLength: 4, maxLength: 4 }),
        (cs, ps) => {
          expect(JSON.stringify(traceLeak(input, cs, ps))).toBe(ref);
        },
      ),
    );
  });

  it("orders the timeline by date", () => {
    const r = traceLeak(leak, [session, exact, sameTitle], []);
    expect(leakTimeline(r.sources).map((t) => t.file_id)).toEqual([3]);
  });

  it("gives every timeline event its file name (regression: the timeline showed 'undefined')", () => {
    const r = traceLeak(leak, [session, exact, sameTitle], []);
    for (const t of leakTimeline(r.sources)) {
      expect(t.file_name).toBe(file(t.file_id).file_name);
      expect(t.file_name).toBeTruthy();
    }
  });

  it("a file never scores lower when the leak shares more with it (property)", () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.boolean(), (sameAuthor, sameOrg, sameSha) => {
        const f = file(9, {
          title: "Annual Water Quality Report",
          author: sameAuthor ? "John Smith" : "Someone Else",
          company: sameOrg ? "EPA" : "NASA",
          sha256: sameSha ? "f".repeat(64) : "e".repeat(64),
        });
        const base = noisyOr(
          sourceEvidence({ ...leak, author: null, company: null, sha256: null }, f).map(
            (e) => e.weight,
          ),
        );
        const full = noisyOr(sourceEvidence(leak, f).map((e) => e.weight));
        expect(full).toBeGreaterThanOrEqual(base);
      }),
    );
  });
});

describe("who wrote this document", () => {
  const target = {
    id: 100,
    title: "Budget plan for fiscal 2005",
    company: "NOAA",
    software: "Microsoft Excel 9",
    created_at: "2004-10-01T09:00:00Z",
  };
  const af = (
    file_id: number,
    identity_id: number,
    extra: Partial<AuthoredFile>,
  ): AuthoredFile => ({
    file_id,
    identity_id,
    name: `person ${identity_id}`,
    title: null,
    company: null,
    software: null,
    created_at: null,
    generic: false,
    ...extra,
  });
  const files = [
    af(1, 1, { company: "NOAA", software: "Microsoft Excel 9.0" }),
    af(2, 1, { company: "NOAA", software: "Microsoft Excel 9.0" }),
    af(3, 2, { software: "Microsoft Excel 9", created_at: "2004-10-01T09:04:00Z" }),
    af(4, 3, { title: "Budget plan for fiscal 2004" }),
    af(5, 4, { company: "NOAA", software: "Microsoft Excel 9", generic: true }),
    af(100, 5, {
      company: "NOAA",
      software: "Microsoft Excel 9",
      created_at: "2004-10-01T09:00:00Z",
    }),
  ];
  it("prefers the person working in the same session, then org + software, then a similar title", () => {
    const r = rankAuthors(target, files);
    expect(r.map((x) => x.item.identity_id)).toEqual([2, 1, 3]);
    expect(r[0]!.evidence[0]!.kind).toBe("same_work_session");
    expect(r[0]!.score).toBeGreaterThanOrEqual(AUTHOR_WEIGHTS.same_work_session);
  });
  it("ignores the target itself and generic names", () => {
    const ids = rankAuthors(target, files).map((x) => x.item.identity_id);
    expect(ids).not.toContain(5);
    expect(ids).not.toContain(4);
  });
  it("frequency baseline counts files in the same organization and software", () => {
    expect(frequencyBaseline(target, files).map((x) => x.identity_id)).toEqual([1, 2]);
  });
});

describe("tampering check", () => {
  it("ranks flagged files, software that cannot make the file type, and version sprawl", () => {
    const tf = (id: number, extra: object) => ({
      id,
      file_name: `${id}`,
      title: null,
      file_type: "DOC",
      software: null,
      sha256: `${id}`,
      flags: [] as string[],
      ...extra,
    });
    const leads = tamperingLeads([
      tf(1, { flags: ["created_before_software_release"] }),
      tf(2, { flags: ["modified_before_created", "date_after_collection"] }),
      tf(3, { file_type: "DOC", software: "Microsoft PowerPoint 10" }),
      tf(4, { title: "Annual budget review" }),
      tf(5, { title: "Annual budget review" }),
      tf(6, { title: "Annual budget review" }),
      tf(7, {}),
    ]);
    expect(leads.map((l) => l.item.id).slice(0, 3)).toEqual([1, 2, 3]);
    expect(leads.find((l) => l.item.id === 4)!.evidence[0]!.text).toMatch(
      /one of 3 different files/,
    );
    expect(leads.find((l) => l.item.id === 7)).toBeUndefined();
  });
  it("only flags software from a family that cannot make the file", () => {
    expect(softwareMismatch("PDF", "Microsoft PowerPoint")).toBeNull();
    expect(softwareMismatch("JPEG", "Adobe Photoshop 7")).toBeNull();
    expect(softwareMismatch("XLS", "Adobe Photoshop 7")).toMatch(/image software/);
    expect(softwareMismatch(null, "x")).toBeNull();
  });
});

describe("person footprint", () => {
  it("counts files per month in the plausible range", () => {
    expect(
      monthlyActivity(["2004-03-02T00:00:00Z", "2004-03-30", "2004-05-01", "1601-01-01", null]),
    ).toEqual([
      { month: "2004-03", files: 2 },
      { month: "2004-05", files: 1 },
    ]);
  });
  it("ranks collaborators by shared files and says how they are linked", () => {
    const c = collaborators([
      { identity_id: 2, name: "B", kind: "they_edited", file_id: 1 },
      { identity_id: 2, name: "B", kind: "same_work_session", file_id: 2 },
      { identity_id: 3, name: "A", kind: "edited_their_file", file_id: 3 },
      { identity_id: 2, name: "B", kind: "they_edited", file_id: 1 },
    ]);
    expect(c).toEqual([
      { identity_id: 2, name: "B", shared_files: 2, how: ["same_work_session", "they_edited"] },
      { identity_id: 3, name: "A", shared_files: 1, how: ["edited_their_file"] },
    ]);
  });
});

describe("dropped-file metadata (read in the browser)", () => {
  it("parses PDF and EXIF dates", () => {
    expect(parsePdfDate("D:20040301120000Z")).toBe("2004-03-01T12:00:00.000Z");
    expect(parsePdfDate("D:20040301120000-05'00'")).toBe("2004-03-01T17:00:00.000Z");
    expect(parsePdfDate("D:2004")).toBe("2004-01-01T00:00:00.000Z");
    expect(parsePdfDate("garbage")).toBeNull();
    expect(exifDateToIso("2004:03:01 12:00:00")).toBe("2004-03-01T12:00:00.000Z");
    expect(exifDateToIso(new Date("2004-03-01T12:00:00Z"))).toBe("2004-03-01T12:00:00.000Z");
    expect(exifDateToIso(42)).toBeNull();
  });
  it("reads Office Open XML core and app properties", () => {
    const core = `<?xml version="1.0"?><cp:coreProperties xmlns:dc="x"><dc:title>Water &amp; Sewer Plan</dc:title><dc:creator>Smith, John</dc:creator><cp:lastModifiedBy>jdoe</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">2004-03-01T10:00:00Z</dcterms:created><dc:subject></dc:subject></cp:coreProperties>`;
    expect(parseCoreXml(core)).toEqual({
      title: "Water & Sewer Plan",
      author: "Smith, John",
      last_modified_by: "jdoe",
      created_at: "2004-03-01T10:00:00Z",
      modified_at: null,
    });
    expect(
      parseAppXml(
        "<Properties><Application>Microsoft Office Word</Application><AppVersion>12.0000</AppVersion><Company>EPA</Company></Properties>",
      ),
    ).toEqual({
      software: "Microsoft Office Word 12",
      company: "EPA",
    });
  });
  it("names the file type from the extension", () => {
    expect(fileTypeFromName("Report.PDF")).toBe("PDF");
    expect(fileTypeFromName("photo.jpg")).toBe("JPEG");
    expect(fileTypeFromName("data.xyz")).toBe("XYZ");
    expect(fileTypeFromName("noext")).toBe("NOEXT");
  });
});
