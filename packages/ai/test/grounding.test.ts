import { describe, expect, it } from "vitest";
import { groundingCheck } from "../src/nl2sql/grounding";
import { templateExplanation } from "../src/explain/explain";

describe("groundingCheck", () => {
  const rows = [
    {
      file_name: "000123.pdf",
      author: "John Smith",
      created_at: new Date("2004-03-02T10:00:00Z"),
      n: "1234",
    },
  ];
  it("accepts sentences whose numbers and names occur in the rows", () => {
    expect(groundingCheck("John Smith wrote 000123.pdf in March 2004.", rows).grounded).toBe(true);
    expect(groundingCheck("There are 1,234 such files.", rows).grounded).toBe(true);
  });
  it("rejects invented numbers and names", () => {
    const r = groundingCheck("Mary Jones wrote 57 files in 1999.", rows);
    expect(r.grounded).toBe(false);
    expect(r.unsupported).toEqual(expect.arrayContaining(["57", "1999", "Mary Jones"]));
  });
  it("does not treat text between two quoted values, or apostrophes, as quotes", () => {
    const support = [
      { field: "software", value: "microsoft word 11" },
      "001522.html",
      "microsoft word 11",
    ];
    expect(
      groundingCheck(
        'The file "001522.html" is connected to "microsoft word 11" because the file\'s software is "microsoft word 11,".',
        support,
      ).grounded,
    ).toBe(true);
    expect(
      groundingCheck('The file "001522.html" was made with "WordPerfect 9".', support),
    ).toMatchObject({ grounded: false, unsupported: expect.arrayContaining(["WordPerfect 9"]) });
  });
  it("matches numbers as whole tokens", () => {
    expect(groundingCheck("12 files", [{ y: "2012" }]).grounded).toBe(false);
    expect(groundingCheck("in 2012", [{ y: "2012-01-01" }]).grounded).toBe(true);
  });
  it("allows explicitly permitted values such as the row count", () => {
    expect(groundingCheck("Found 41 records.", rows, ["41"]).grounded).toBe(true);
  });
});

describe("templateExplanation", () => {
  const base = { source_label: "File 1", target_label: "File 2" };
  it("explains each rule from its evidence only", () => {
    expect(
      templateExplanation({
        ...base,
        rule: "authored_by",
        evidence: { fields: [{ field: "author", value: "Smith, John" }] },
      }),
    ).toBe('File 1 lists "Smith, John" as its author.');
    expect(
      templateExplanation({ ...base, rule: "duplicate_of", evidence: { fields: [] } }),
    ).toContain("same content hash");
    const near = templateExplanation({
      ...base,
      rule: "created_near",
      evidence: {
        fields: [
          { field: "created_at", value: "a" },
          { field: "software", value: "pagemaker 7" },
        ],
        detail: { gap_minutes: 6 },
      },
    });
    expect(near).toBe(
      'File 1 and File 2 were created 6 minutes apart with the same authoring software ("pagemaker 7").',
    );
    for (const rule of ["last_modified_by", "created_with", "captured_with", "other"])
      expect(
        templateExplanation({ ...base, rule, evidence: { fields: [] } }).length,
      ).toBeGreaterThan(10);
  });
});
