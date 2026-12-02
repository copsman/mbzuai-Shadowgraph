import { normalizeSoftware } from "../software";
import { EvidenceBoard, gapMinutes, titleSimilarity, type Lead } from "./evidence";

/**
 * "Who wrote this document?" (US-21). For a file whose author field is empty or generic, rank people by how their
 * other files resemble it: same work session, same organization and software, similar titles, close dates.
 */
export const AUTHOR_WEIGHTS = {
  same_work_session: 0.6,
  same_org_and_software: 0.25,
  same_organization: 0.1,
  same_software: 0.06,
  similar_title: 0.4, // scaled by title similarity
  same_day_same_software: 0.2,
} as const;

export interface TargetFile {
  id?: number;
  title?: string | null;
  company?: string | null;
  software?: string | null;
  created_at?: string | null;
}
export interface AuthoredFile {
  file_id: number;
  title: string | null;
  company: string | null;
  software: string | null;
  created_at: string | null;
  identity_id: number;
  name: string;
  generic: boolean;
}

export function authorEvidence(t: TargetFile, f: AuthoredFile) {
  const ev: { kind: string; weight: number; text: string; ref: string }[] = [];
  const ref = `file:${f.file_id}`;
  const label = f.title ?? `file ${f.file_id}`;
  const sw = normalizeSoftware(t.software);
  const sameSw = !!sw && sw === normalizeSoftware(f.software);
  const sameOrg =
    !!t.company && !!f.company && t.company.trim().toLowerCase() === f.company.trim().toLowerCase();
  const gap = gapMinutes(t.created_at, f.created_at);
  if (gap !== null && gap <= 10 && sameSw)
    ev.push({
      kind: "same_work_session",
      weight: AUTHOR_WEIGHTS.same_work_session,
      text: `wrote “${label}” ${Math.round(gap)} min apart with the same software`,
      ref,
    });
  else if (gap !== null && gap <= 24 * 60 && sameSw)
    ev.push({
      kind: "same_day_same_software",
      weight: AUTHOR_WEIGHTS.same_day_same_software,
      text: `wrote “${label}” the same day with the same software`,
      ref,
    });
  if (sameOrg && sameSw)
    ev.push({
      kind: "same_org_and_software",
      weight: AUTHOR_WEIGHTS.same_org_and_software,
      text: `same organization and software in “${label}”`,
      ref,
    });
  else if (sameOrg)
    ev.push({
      kind: "same_organization",
      weight: AUTHOR_WEIGHTS.same_organization,
      text: `same organization “${f.company}” in “${label}”`,
      ref,
    });
  else if (sameSw)
    ev.push({
      kind: "same_software",
      weight: AUTHOR_WEIGHTS.same_software,
      text: `same software “${f.software}” in “${label}”`,
      ref,
    });
  const sim = titleSimilarity(t.title, f.title);
  if (sim >= 0.3)
    ev.push({
      kind: "similar_title",
      weight: Math.round(AUTHOR_WEIGHTS.similar_title * sim * 100) / 100,
      text: `similar title “${label}” (${Math.round(sim * 100)}% of words)`,
      ref,
    });
  return ev;
}

/** Code score: evidence from each person's other files, combined per person; the target file itself is ignored. */
export function rankAuthors(
  t: TargetFile,
  files: AuthoredFile[],
  limit = 10,
): Lead<{ identity_id: number; name: string }>[] {
  const board = new EvidenceBoard<{ identity_id: number; name: string }>((p) => p.name);
  for (const f of files) {
    if (f.generic || (t.id !== undefined && f.file_id === t.id)) continue;
    // per person, each kind of evidence counts once per file but up to 3 files add up
    for (const e of authorEvidence(t, f))
      board.add(`identity:${f.identity_id}`, { identity_id: f.identity_id, name: f.name }, e);
  }
  return board.ranked(limit);
}

/** Baseline for the attribution benchmark: the person with the most files in the same organization and software. */
export function frequencyBaseline(t: TargetFile, files: AuthoredFile[], limit = 10) {
  const sw = normalizeSoftware(t.software);
  const counts = new Map<number, { identity_id: number; name: string; n: number }>();
  for (const f of files) {
    if (f.generic || (t.id !== undefined && f.file_id === t.id)) continue;
    const sameOrg =
      !!t.company && f.company?.trim().toLowerCase() === t.company.trim().toLowerCase();
    const sameSw = !!sw && normalizeSoftware(f.software) === sw;
    if (!sameOrg && !sameSw) continue;
    const c = counts.get(f.identity_id) ?? { identity_id: f.identity_id, name: f.name, n: 0 };
    c.n += sameOrg && sameSw ? 2 : 1;
    counts.set(f.identity_id, c);
  }
  return [...counts.values()]
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name) || a.identity_id - b.identity_id)
    .slice(0, limit);
}
