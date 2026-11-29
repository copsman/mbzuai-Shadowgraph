/** Trims, collapses whitespace and strips control characters; returns null for empty/placeholder values. */
export function clean(value: unknown, maxLen = 300): string | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) value = value.filter((v) => typeof v === "string").join("; ");
  if (typeof value === "number") value = String(value);
  if (typeof value !== "string") return null;
  // eslint-disable-next-line no-control-regex -- stripping control characters is the intent
  const CONTROL = /[\u0000-\u001f\u007f]/g;
  const s = value
    .replace(CONTROL, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!s || /^[_\-.?*\s]+$/.test(s) || /^(untitled|none|null|n\/a|unknown)$/i.test(s)) return null;
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

export function toInt(value: unknown): number | null {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number.parseInt(value, 10)
        : NaN;
  return Number.isFinite(n) && n >= 0 && n < 2_147_483_647 ? Math.trunc(n) : null;
}

/** Lower-cases, removes diacritics and punctuation, collapses whitespace. */
export function fold(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9@ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
