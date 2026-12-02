/** Years the collection can plausibly contain; the extractor accepts 1980–2030 (packages/core/src/dates.ts). */
export const YEAR_MIN = 1980;
export const YEAR_MAX = 2030;

const year = (v: string | undefined): number | undefined => {
  if (!v || !/^\d{4}$/.test(v.trim())) return undefined;
  const n = Number(v.trim());
  return n >= YEAR_MIN && n <= YEAR_MAX ? n : undefined;
};

/**
 * The creation-year range from the search form (inclusive). Invalid or out-of-range years are ignored, and a
 * reversed range is put in order, so a typo never hides every file.
 */
export function yearRange(
  from?: string,
  to?: string,
): { createdFrom?: number; createdTo?: number } {
  const a = year(from);
  const b = year(to);
  if (a !== undefined && b !== undefined && a > b) return { createdFrom: b, createdTo: a };
  return {
    ...(a !== undefined ? { createdFrom: a } : {}),
    ...(b !== undefined ? { createdTo: b } : {}),
  };
}

/** " created in 2004", " created 2004–2006", " created in or after 2004"; empty without a range. */
export function yearRangeText(r: { createdFrom?: number; createdTo?: number }): string {
  const { createdFrom: a, createdTo: b } = r;
  if (a && b) return a === b ? ` created in ${a}` : ` created ${a}–${b}`;
  if (a) return ` created in or after ${a}`;
  if (b) return ` created in or before ${b}`;
  return "";
}
