import { normalizeName } from "../names";
import { normalizeSoftware } from "../software";
import {
  EvidenceBoard,
  gapMinutes,
  titleSimilarity,
  type EvidenceItem,
  type Lead,
} from "./evidence";

/**
 * Leaked-document trace (US-20). Given the metadata of a leaked file, rank (1) the files in the collection it most
 * likely came from and (2) the people behind those files. Weights are named constants so the method can be read,
 * tested and reported; the database supplies candidates, this module decides.
 */
export const LEAK_WEIGHTS = {
  identical_content: 0.97, // same SHA-256: the very same file
  same_title: 0.75, // title similarity 1.0; scaled by similarity above 0.5
  same_author_name: 0.45,
  same_editor_name: 0.35,
  same_work_session: 0.5, // created ≤ 10 min apart with the same software or camera
  same_software: 0.08,
  same_organization: 0.12,
  close_in_time: 0.1, // created within 30 days
} as const;

/** For suspects: how much a person's role on a source file counts. */
export const ROLE_FACTOR = { author: 1, last_editor: 0.8 } as const;

export interface LeakInput {
  sha256?: string | null;
  title?: string | null;
  author?: string | null;
  last_modified_by?: string | null;
  company?: string | null;
  software?: string | null;
  created_at?: string | null;
  camera?: string | null;
}

export interface CandidateFile {
  id: number;
  file_name: string;
  title: string | null;
  sha256: string;
  author: string | null;
  last_modified_by: string | null;
  company: string | null;
  software: string | null;
  created_at: string | null;
  camera?: string | null;
}

export interface PersonLink {
  file_id: number;
  identity_id: number;
  name: string;
  role: keyof typeof ROLE_FACTOR;
  generic: boolean;
}

const nameKey = (v: string | null | undefined) => normalizeName(v)?.norm ?? null;
const swKey = (v: string | null | undefined) => normalizeSoftware(v);
const label = (f: CandidateFile) => f.title || f.file_name;

/** Evidence that a candidate file is the source of (or closely related to) the leaked file. */
export function sourceEvidence(leak: LeakInput, f: CandidateFile): EvidenceItem[] {
  const ev: EvidenceItem[] = [];
  const ref = `file:${f.id}`;
  if (leak.sha256 && f.sha256 && leak.sha256.toLowerCase() === f.sha256.toLowerCase())
    ev.push({
      kind: "identical_content",
      weight: LEAK_WEIGHTS.identical_content,
      text: "identical content (same SHA-256)",
      ref,
    });
  const sim = titleSimilarity(leak.title, f.title);
  if (sim >= 0.5)
    ev.push({
      kind: "same_title",
      weight: Math.round(LEAK_WEIGHTS.same_title * sim * 100) / 100,
      text: `title “${f.title}” matches (${Math.round(sim * 100)}% of words)`,
      ref,
    });
  const la = nameKey(leak.author);
  if (la && (la === nameKey(f.author) || la === nameKey(f.last_modified_by)))
    ev.push({
      kind: "same_author_name",
      weight: LEAK_WEIGHTS.same_author_name,
      text: `same author name “${leak.author}”`,
      ref,
    });
  const le = nameKey(leak.last_modified_by);
  if (le && le !== la && (le === nameKey(f.last_modified_by) || le === nameKey(f.author)))
    ev.push({
      kind: "same_editor_name",
      weight: LEAK_WEIGHTS.same_editor_name,
      text: `same last editor “${leak.last_modified_by}”`,
      ref,
    });
  const ls = swKey(leak.software);
  const sameSoftware = !!ls && ls === swKey(f.software);
  const sameCamera =
    !!leak.camera && !!f.camera && leak.camera.toLowerCase() === f.camera.toLowerCase();
  const gap = gapMinutes(leak.created_at, f.created_at);
  if (gap !== null && gap <= 10 && (sameSoftware || sameCamera))
    ev.push({
      kind: "same_work_session",
      weight: LEAK_WEIGHTS.same_work_session,
      text: `created ${Math.round(gap)} min apart with the same ${sameCamera ? "camera" : "software"}`,
      ref,
    });
  else if (gap !== null && gap <= 30 * 24 * 60)
    ev.push({
      kind: "close_in_time",
      weight: LEAK_WEIGHTS.close_in_time,
      text: `created ${Math.round(gap / 1440)} days apart`,
      ref,
    });
  if (sameSoftware)
    ev.push({
      kind: "same_software",
      weight: LEAK_WEIGHTS.same_software,
      text: `same software “${f.software}”`,
      ref,
    });
  if (
    leak.company &&
    f.company &&
    leak.company.trim().toLowerCase() === f.company.trim().toLowerCase()
  )
    ev.push({
      kind: "same_organization",
      weight: LEAK_WEIGHTS.same_organization,
      text: `same organization “${f.company}”`,
      ref,
    });
  return ev;
}

export interface LeakResult {
  sources: Lead<CandidateFile>[];
  suspects: Lead<{ identity_id: number; name: string }>[];
}

/**
 * Sources are candidate files ranked by their evidence. Suspects are the people on those files: each source
 * contributes its score × role factor, plus a direct match when the leaked file names them.
 */
export function traceLeak(
  leak: LeakInput,
  candidates: CandidateFile[],
  people: PersonLink[],
  opts: { minSourceScore?: number } = {},
): LeakResult {
  const files = new EvidenceBoard<CandidateFile>();
  for (const f of candidates)
    for (const e of sourceEvidence(leak, f)) files.add(`file:${f.id}`, f, e);
  const sources = files.ranked(50).filter((s) => s.score >= (opts.minSourceScore ?? 0.1));
  const byFile = new Map(sources.map((s) => [s.item.id, s]));
  // Per person and role, the strongest source counts (several copies of one document are not independent evidence);
  // the number of sources is reported, not multiplied in.
  const roles = new Map<
    string,
    {
      identity_id: number;
      name: string;
      role: PersonLink["role"];
      best: Lead<CandidateFile>;
      files: Set<number>;
    }
  >();
  for (const p of people) {
    if (p.generic) continue;
    const src = byFile.get(p.file_id);
    if (!src) continue;
    const key = `${p.identity_id}|${p.role}`;
    const cur = roles.get(key);
    if (!cur)
      roles.set(key, {
        identity_id: p.identity_id,
        name: p.name,
        role: p.role,
        best: src,
        files: new Set([p.file_id]),
      });
    else {
      cur.files.add(p.file_id);
      // equal scores: the lower file id, so the result never depends on the order rows arrive in
      if (
        src.score > cur.best.score ||
        (src.score === cur.best.score && src.item.id < cur.best.item.id)
      )
        cur.best = src;
    }
  }
  const suspects = new EvidenceBoard<{ identity_id: number; name: string }>((p) => p.name);
  for (const r of roles.values()) {
    const what = r.role === "author" ? "author" : "last editor";
    const n = r.files.size;
    suspects.add(
      `identity:${r.identity_id}`,
      { identity_id: r.identity_id, name: r.name },
      {
        kind: r.role,
        weight: Math.round(r.best.score * ROLE_FACTOR[r.role] * 1000) / 1000,
        text:
          n === 1
            ? `${what} of “${label(r.best.item)}” (source score ${r.best.score.toFixed(2)})`
            : `${what} of ${n} likely sources, strongest “${label(r.best.item)}” (source score ${r.best.score.toFixed(2)})`,
        ref: `identity:${r.identity_id}`,
      },
    );
  }
  return { sources, suspects: suspects.ranked(20) };
}

/** Facts for the grounded case summary of a leak trace: the top 5 sources and the top 5 suspects with their evidence. */
export function leakCaseFacts(subject: string, r: LeakResult) {
  return {
    scenario: "leak" as const,
    subject,
    leads: r.sources.slice(0, 5).map((s) => ({
      label: label(s.item),
      score: s.score,
      evidence: s.evidence.map((e) => e.text),
    })),
    related: r.suspects.slice(0, 5).map((s) => ({
      label: s.item.name,
      score: s.score,
      evidence: s.evidence.map((e) => e.text),
    })),
  };
}

/** Chronological events of the top sources (for the case timeline). */
export function leakTimeline(sources: Lead<CandidateFile>[], max = 20) {
  return sources
    .filter((s) => s.item.created_at)
    .slice(0, max)
    .map((s) => ({
      at: s.item.created_at!,
      file_id: s.item.id,
      file_name: s.item.file_name,
      label: label(s.item),
      score: s.score,
    }))
    .sort((a, b) => a.at.localeCompare(b.at));
}
