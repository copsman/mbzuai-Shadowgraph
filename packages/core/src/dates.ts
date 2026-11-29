/**
 * Parses an ExifTool date ("YYYY:MM:DD HH:MM:SS", optional fractional seconds and "Z"/"±HH:MM")
 * into an ISO-8601 UTC string. Dates without a zone are interpreted as UTC (documented limitation).
 * Returns null for empty, zero ("0000:00:00") or implausible dates (outside 1980..2030).
 */
export function parseExifDate(value: unknown, minYear = 1980, maxYear = 2030): string | null {
  const raw =
    typeof value === "string"
      ? value
      : value && typeof value === "object" && "rawValue" in value
        ? String((value as { rawValue: unknown }).rawValue)
        : null;
  if (!raw) return null;
  const m = raw
    .trim()
    .match(
      /^(\d{4})[:-](\d{2})[:-](\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?/,
    );
  if (!m) return null;
  const [, y, mo, d, h = "00", mi = "00", s = "00", tz] = m;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  if (year < minYear || year > maxYear || month < 1 || month > 12 || day < 1 || day > 31)
    return null;
  const calendar = new Date(Date.UTC(year, month - 1, day));
  if (calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) return null; // e.g. Feb 31
  let offsetMin = 0;
  if (tz && tz !== "Z") {
    const sign = tz.startsWith("-") ? -1 : 1;
    const digits = tz.slice(1).replace(":", "");
    offsetMin = sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4)));
  }
  const date = new Date(
    Date.UTC(year, month - 1, day, Number(h), Number(mi), Number(s)) - offsetMin * 60_000,
  );
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function minutesBetween(a: string, b: string): number {
  return Math.abs(Date.parse(a) - Date.parse(b)) / 60_000;
}
