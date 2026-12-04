import type { JsonObject } from "./types";

/** Rule-based metadata consistency checks (US-10). Dates and arithmetic stay in code. */
export interface FlagInput {
  created_at: string | null;
  modified_at: string | null;
  software: string | null;
}

export interface Flag {
  rule: "modified_before_created" | "date_after_collection" | "created_before_software_release";
  detail: JsonObject;
}

/** Govdocs1 was crawled in 2008-2009; later embedded dates cannot be genuine. */
export const COLLECTION_END = "2010-01-01T00:00:00.000Z";

/** First release year of common authoring software (major version granularity). */
export const SOFTWARE_RELEASE_YEAR: [RegExp, number][] = [
  [/\bword 8\b/, 1997],
  [/\bword 9\b/, 1999],
  [/\bword 10\b/, 2001],
  [/\bword 11\b/, 2003],
  [/\bword 12\b/, 2006],
  [/\bexcel 8\b/, 1997],
  [/\bexcel 9\b/, 1999],
  [/\bexcel 10\b/, 2001],
  [/\bexcel 11\b/, 2003],
  [/\bexcel 12\b/, 2006],
  [/\bdistiller 4\b/, 1999],
  [/\bdistiller 5\b/, 2001],
  [/\bdistiller 6\b/, 2003],
  [/\bdistiller 7\b/, 2005],
  [/\bdistiller 8\b/, 2006],
  [/\bdistiller 9\b/, 2008],
  [/\bpdfmaker 5\b/, 2001],
  [/\bpdfmaker 6\b/, 2003],
  [/\bpdfmaker 7\b/, 2005],
  [/\bpdfmaker 8\b/, 2006],
  [/\bpdfmaker 9\b/, 2008],
  [/\bphotoshop cs\b(?! ?\d)/, 2003],
  [/\bphotoshop cs2\b/, 2005],
  [/\bphotoshop cs3\b/, 2007],
  [/\bphotoshop cs4\b/, 2008],
];

export function softwareReleaseYear(software: string | null): number | null {
  if (!software) return null;
  for (const [re, year] of SOFTWARE_RELEASE_YEAR) if (re.test(software)) return year;
  return null;
}

export function checkFile(x: FlagInput): Flag[] {
  const flags: Flag[] = [];
  if (
    x.created_at &&
    x.modified_at &&
    Date.parse(x.modified_at) < Date.parse(x.created_at) - 60_000
  )
    flags.push({
      rule: "modified_before_created",
      detail: { created_at: x.created_at, modified_at: x.modified_at },
    });
  for (const [field, v] of [
    ["created_at", x.created_at],
    ["modified_at", x.modified_at],
  ] as const)
    if (v && v >= COLLECTION_END)
      flags.push({ rule: "date_after_collection", detail: { field, value: v } });
  const rel = softwareReleaseYear(x.software);
  if (rel && x.created_at && new Date(x.created_at).getUTCFullYear() < rel)
    flags.push({
      rule: "created_before_software_release",
      detail: { software: x.software, release_year: rel, created_at: x.created_at },
    });
  // de-duplicate rule names (date_after_collection can fire twice)
  return flags.filter((fl, i) => flags.findIndex((g) => g.rule === fl.rule) === i);
}
