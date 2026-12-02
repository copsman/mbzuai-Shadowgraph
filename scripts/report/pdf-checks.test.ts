import { describe, expect, it } from "vitest";
import { checkReportPdf, freeSpaceBelow, REQUIRED_HEADINGS } from "./pdf-checks";

const SHA = "86ad0914f4f47f7bac3297876de9f2708c24d3dd";
const URL = "https://github.com/copsman/mbzuai-Shadowgraph";
const A4 = "595.304 x 841.89 pts (A4)";
const expectations = { sha: SHA, repoUrl: URL, maxMainPages: 4, secrets: { GRADER_PASSWORD: "pw-123456" } };

/** A well-formed report: headings spread over four pages, then the appendices. */
const good = (): string[] => [
  "Title\nAbstract\ntext\n1. Motivation and objectives\ntext\n1",
  "2. Architecture and implementation\ntext\n2",
  "3. Testing, evaluation and results\ntext\n3",
  `4. Deliverables, setup and use\nRepository: ${URL}\nSubmitted version: commit ${SHA}\n5. Conclusion\ntext\n4`,
  "Appendix A. Detailed results\ntables\n5",
];

describe("checkReportPdf", () => {
  it("accepts a report within the brief", () => {
    expect(checkReportPdf({ pages: good(), pageSize: A4 }, expectations)).toEqual({ problems: [], mainPages: 4 });
  });

  it("rejects more than four pages before Appendix A", () => {
    const pages = good();
    pages.splice(4, 0, "the conclusion's last line\n5");
    const r = checkReportPdf({ pages, pageSize: A4 }, expectations);
    expect(r.mainPages).toBe(5);
    expect(r.problems).toContain("the main report has 5 pages before Appendix A (limit 4)");
  });

  it("rejects an empty page in the main report", () => {
    const pages = good();
    pages.splice(3, 0, "\n 4 \n");
    expect(checkReportPdf({ pages, pageSize: A4 }, { ...expectations, maxMainPages: 5 }).problems).toEqual(["page 4 is empty"]);
  });

  it("rejects a page size other than A4", () => {
    expect(checkReportPdf({ pages: good(), pageSize: "612 x 792 pts (letter)" }, expectations).problems).toEqual([
      "page size is not A4: 612 x 792 pts (letter)",
    ]);
  });

  it("requires every section before Appendix A, in order", () => {
    const swapped = good();
    swapped[1] = "3. Testing, evaluation and results\n2";
    swapped[2] = "2. Architecture and implementation\n3";
    expect(checkReportPdf({ pages: swapped, pageSize: A4 }, expectations).problems).toEqual(["heading out of order: 3. Testing, evaluation and results"]);
    const late = good();
    late[3] = late[3]!.replace("5. Conclusion\n", "");
    late[4] = `5. Conclusion\n${late[4]}`;
    // the conclusion now sits on the appendix page, after the break
    expect(checkReportPdf({ pages: late, pageSize: A4 }, expectations).problems).toEqual(["heading missing before Appendix A: 5. Conclusion"]);
    expect(REQUIRED_HEADINGS[0]).toBe("Abstract");
  });

  it("requires the exact commit and the repository URL, even when a line break splits them", () => {
    const split = good();
    split[3] = split[3]!.replace(SHA, `${SHA.slice(0, 20)}\n${SHA.slice(20)}`);
    expect(checkReportPdf({ pages: split, pageSize: A4 }, expectations).problems).toEqual([]);
    const missing = good().map((p) => p.replace(SHA, SHA.slice(0, 7)).replace(URL, "the repository"));
    expect(checkReportPdf({ pages: missing, pageSize: A4 }, expectations).problems).toEqual([
      `the exact commit hash ${SHA} is missing`,
      `the repository URL ${URL} is missing`,
    ]);
  });

  it("names a leaked secret without printing its value", () => {
    const pages = good();
    pages[3] += "\nGrader login: user grader, password pw-123456";
    const r = checkReportPdf({ pages, pageSize: A4 }, expectations);
    expect(r.problems).toEqual(["the document contains the value of GRADER_PASSWORD"]);
    expect(r.problems.join(" ")).not.toContain("pw-123456");
  });

  it("rejects missing-value markers", () => {
    const pages = good();
    pages[2] += "\nmedian undefined s, NaN%";
    expect(checkReportPdf({ pages, pageSize: A4 }, expectations).problems).toEqual([
      'the document contains "undefined"',
      'the document contains "NaN"',
    ]);
  });

  it("reports a missing appendix", () => {
    const r = checkReportPdf({ pages: good().slice(0, 4), pageSize: A4 }, expectations);
    expect(r.problems).toEqual(["no Appendix A heading found"]);
  });
});

describe("freeSpaceBelow", () => {
  it("measures from the lowest word inside the text area and ignores the footer", () => {
    expect(freeSpaceBelow([100, 706.5, 805.5], 771)).toBeCloseTo(64.5);
    expect(freeSpaceBelow([805.5], 771)).toBe(771);
    expect(freeSpaceBelow([780], 771)).toBe(771);
  });
});
