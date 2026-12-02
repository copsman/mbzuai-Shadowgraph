/**
 * The brief's hard limits, checked on the text of the rendered PDF (one string per page): A4, at most four pages
 * before Appendix A with no empty page among them, the required sections in order, the repository URL and the exact
 * commit hash. It also checks that no secret value and no missing-value marker reached the document.
 */

export const REQUIRED_HEADINGS = [
  "Abstract",
  "1. Motivation and objectives",
  "2. Architecture and implementation",
  "3. Testing, evaluation and results",
  "4. Deliverables, setup and use",
  "5. Conclusion",
] as const;

export interface PdfFacts {
  /** text of each page, in order */
  pages: string[];
  /** pdfinfo's "Page size" line, e.g. "595.304 x 841.89 pts (A4)" */
  pageSize: string;
}
export interface PdfExpectations {
  sha: string;
  repoUrl: string;
  maxMainPages: number;
  /** secret values that must not appear, by name; the values themselves are never printed */
  secrets: Record<string, string>;
}
export interface PdfCheck {
  problems: string[];
  /** pages before Appendix A */
  mainPages: number;
}

const lines = (page: string) => page.split("\n").map((l) => l.trim());
const isBlank = (page: string) => page.replace(/\s+/g, "").replace(/^\d+$/, "") === "";

export function checkReportPdf(f: PdfFacts, e: PdfExpectations): PdfCheck {
  const problems: string[] = [];
  if (!/\(A4\)/.test(f.pageSize)) problems.push(`page size is not A4: ${f.pageSize}`);

  const appendix = f.pages.findIndex((p) => lines(p).some((l) => l.startsWith("Appendix A.")));
  const mainPages = appendix < 0 ? f.pages.length : appendix;
  if (appendix < 0) problems.push("no Appendix A heading found");
  if (mainPages > e.maxMainPages) problems.push(`the main report has ${mainPages} pages before Appendix A (limit ${e.maxMainPages})`);
  f.pages.slice(0, mainPages).forEach((p, i) => {
    if (isBlank(p)) problems.push(`page ${i + 1} is empty`);
  });

  // required headings, in order, all before Appendix A
  const main = f.pages.slice(0, mainPages).flatMap(lines);
  let at = -1;
  for (const h of REQUIRED_HEADINGS) {
    const i = main.indexOf(h, at + 1);
    if (i < 0) problems.push(main.includes(h) ? `heading out of order: ${h}` : `heading missing before Appendix A: ${h}`);
    else at = i;
  }

  // pdftotext may break a long link across lines, so compare without whitespace
  const flat = f.pages.join("\n").replace(/\s+/g, "");
  if (!flat.includes(e.sha)) problems.push(`the exact commit hash ${e.sha} is missing`);
  if (!flat.includes(e.repoUrl)) problems.push(`the repository URL ${e.repoUrl} is missing`);

  const all = f.pages.join("\n");
  for (const [name, value] of Object.entries(e.secrets))
    if (value && (all.includes(value) || flat.includes(value))) problems.push(`the document contains the value of ${name}`);
  for (const bad of ["undefined", "NaN", "[object Object]"])
    if (all.includes(bad)) problems.push(`the document contains "${bad}"`);

  return { problems, mainPages };
}

/** Free space at the bottom of a page, in points, from word boxes (yMax measured from the top). */
export function freeSpaceBelow(wordBottoms: number[], textAreaBottom: number): number {
  const inArea = wordBottoms.filter((y) => y <= textAreaBottom + 1);
  return inArea.length ? Math.max(0, textAreaBottom - Math.max(...inArea)) : textAreaBottom;
}
