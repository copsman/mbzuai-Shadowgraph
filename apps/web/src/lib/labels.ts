/** Plain-language labels shared by pages, the graph and tests (one wording for operators). */
export const FLAG_INFO: Record<string, { label: string; description: string }> = {
  modified_before_created: {
    label: "Modified before created",
    description:
      "The embedded modification date is earlier than the creation date — possible clock error or editing of metadata.",
  },
  date_after_collection: {
    label: "Date after collection",
    description:
      "A date is later than when the corpus was collected — the clock or the metadata was wrong.",
  },
  created_before_software_release: {
    label: "Older than its software",
    description:
      "The file claims a creation date before the software that made it was released — a sign of backdating.",
  },
};

export function flagLabel(rule: string): string {
  return FLAG_INFO[rule]?.label ?? humanize(rule);
}

export const LINK_LABEL: Record<string, string> = {
  authored_by: "author",
  last_modified_by: "last editor",
  created_with: "software",
  captured_with: "camera",
  duplicate_of: "exact duplicate",
  created_near: "same work session",
  same_person: "same person",
};

export function linkLabel(rule: string): string {
  return LINK_LABEL[rule] ?? humanize(rule);
}

export function humanize(s: string): string {
  const t = s.replace(/[_-]+/g, " ").trim();
  return t ? t[0]!.toUpperCase() + t.slice(1) : t;
}

export function fmtDate(d: unknown, withTime = true): string {
  if (!d) return "—";
  const date = d instanceof Date ? d : new Date(String(d));
  if (Number.isNaN(date.getTime())) return "—";
  const iso = date.toISOString();
  return withTime ? iso.slice(0, 16).replace("T", " ") : iso.slice(0, 10);
}

/** "1 file", "2 files", "1 person", "3 people": the noun for a count. */
export function noun(n: number, one: string, many = `${one}s`): string {
  return n === 1 ? one : many;
}

/** What "generic" means wherever the badge appears (#62). */
export const GENERIC_TEXT =
  "A shared account or default value (such as “Administrator” or very common software). It is kept but not used to link files.";

/**
 * The model behind a decision, in words: "jev-1.14.0+v2" → "TypeSafe Jev 1.14.0 with identity rules v2"
 * (#62: operators read the raw version string as jargon).
 */
export function modelLabel(source: unknown): string {
  const s = typeof source === "string" ? source.trim() : "";
  if (!s) return "not decided";
  const jev = /^jev-(\d+(?:\.\d+)*)(?:\+v(\d+))?$/.exec(s);
  if (jev) return `TypeSafe Jev ${jev[1]}${jev[2] ? ` with identity rules v${jev[2]}` : ""}`;
  if (/^gpt-/i.test(s)) return `OpenAI GPT (${s})`;
  return s;
}

/** The note under an edge explanation: who wrote it. */
export function explanationNote(source: string | null | undefined): string {
  if (source === "template" || source === "template-fallback")
    return "written from the evidence fields by a fixed template";
  return source
    ? `written by ${modelLabel(source)} and checked against the evidence`
    : "AI, checked against the evidence";
}
