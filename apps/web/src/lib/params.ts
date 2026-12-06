/**
 * Query parameters as Next.js passes them to a page: a key given twice (`?q=a&q=b`) arrives as an array, which the
 * pages' string handling (`.trim()`, `Number()`) does not expect.
 */
export type RawParams = Record<string, string | string[] | undefined>;

/** Each key's first value, so `?q=a&q=b` reads as `q = "a"`. */
export function readParams(sp: RawParams): Record<string, string | undefined> {
  return Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
}

/** A 1-based page number: a whole number of at least 1, otherwise page 1 (so `?page=1.3` cannot make a fractional OFFSET). */
export function pageParam(value: string | undefined): number {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 1 ? n : 1;
}
