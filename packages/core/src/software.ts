import { clean, fold } from "./text";

/**
 * Normalizes an authoring-software string to a stable label used as a hub node, e.g.
 * "Microsoft Word 10.0" -> "microsoft word 10", "Acrobat PDFMaker 6.0 for Word" -> "acrobat pdfmaker 6 for word".
 * Versions are kept to major version: "same software" should mean the same installed product line.
 */
export function normalizeSoftware(value: unknown): string | null {
  const s = clean(value, 200);
  if (!s) return null;
  // PDFMaker-style creators embed the source document name: "Microsoft Word - report.doc"
  const withoutDocName = s.replace(/\s+-\s+.+\.(docx?|xlsx?|pptx?|rtf|wpd|txt|pub|vsd)\s*$/i, "");
  let f = fold(withoutDocName.replace(/\(.*?\)/g, " "));
  f = f.replace(/\b(\d+)(?: \d+)+\b/g, "$1"); // "10 0 6612" -> "10"
  f = f
    .replace(/\b(build|version|ver|v)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return f.length >= 2 ? f.slice(0, 120) : null;
}

/** Chooses the most specific authoring-software value from extracted tags, in priority order. */
export function pickSoftware(tags: {
  software?: unknown;
  creatorTool?: unknown;
  producer?: unknown;
  generator?: unknown;
  application?: unknown;
}): string | null {
  for (const v of [
    tags.software,
    tags.creatorTool,
    tags.application,
    tags.generator,
    tags.producer,
  ]) {
    const n = normalizeSoftware(v);
    if (n) return n;
  }
  return null;
}
