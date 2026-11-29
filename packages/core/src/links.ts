import { minutesBetween } from "./dates";
import type { EdgeDraft } from "./types";

/** Minimal view of a file needed by the link engine. Keys refer to hub nodes. */
export interface LinkFile {
  id: number;
  sha256: string;
  created_at: string | null;
  author_key: string | null;
  author_raw: string | null;
  author_generic: boolean;
  lmb_key: string | null;
  lmb_raw: string | null;
  lmb_generic: boolean;
  software_key: string | null;
  software_raw: string | null;
  software_generic: boolean;
  device_key: string | null;
  device_raw: string | null;
}

export interface LinkOptions {
  /** Maximum creation-time gap (minutes) for a created_near link. Proposal: 10. */
  windowMinutes: number;
}

export const DEFAULT_LINK_OPTIONS: LinkOptions = { windowMinutes: 10 };

const f = (file_id: number, field: string, value: string) => ({ file_id, field, value });

/** File -> hub edges (person, software, device). Generic hubs are kept but flagged (hidden by default). */
export function hubEdges(files: LinkFile[]): EdgeDraft[] {
  const out: EdgeDraft[] = [];
  for (const x of files) {
    const src = String(x.id);
    if (x.author_key)
      out.push({
        src_type: "file",
        src_key: src,
        dst_type: "person",
        dst_key: x.author_key,
        rule: "authored_by",
        generic: x.author_generic,
        evidence: { fields: [f(x.id, "author", x.author_raw ?? x.author_key)] },
      });
    if (x.lmb_key && x.lmb_key !== x.author_key)
      out.push({
        src_type: "file",
        src_key: src,
        dst_type: "person",
        dst_key: x.lmb_key,
        rule: "last_modified_by",
        generic: x.lmb_generic,
        evidence: { fields: [f(x.id, "last_modified_by", x.lmb_raw ?? x.lmb_key)] },
      });
    if (x.software_key)
      out.push({
        src_type: "file",
        src_key: src,
        dst_type: "software",
        dst_key: x.software_key,
        rule: "created_with",
        generic: x.software_generic,
        evidence: { fields: [f(x.id, "software", x.software_raw ?? x.software_key)] },
      });
    if (x.device_key)
      out.push({
        src_type: "file",
        src_key: src,
        dst_type: "device",
        dst_key: x.device_key,
        rule: "captured_with",
        generic: false,
        evidence: { fields: [f(x.id, "camera", x.device_raw ?? x.device_key)] },
      });
  }
  return out;
}

/** Exact duplicates (same SHA-256): star-linked to the lowest id, so n copies give n-1 edges. */
export function duplicateEdges(files: LinkFile[]): EdgeDraft[] {
  const bySha = new Map<string, LinkFile[]>();
  for (const x of files) bySha.set(x.sha256, [...(bySha.get(x.sha256) ?? []), x]);
  const out: EdgeDraft[] = [];
  for (const group of bySha.values()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => a.id - b.id);
    const canon = sorted[0]!;
    for (const other of sorted.slice(1)) {
      out.push({
        src_type: "file",
        src_key: String(other.id),
        dst_type: "file",
        dst_key: String(canon.id),
        rule: "duplicate_of",
        generic: false,
        evidence: {
          fields: [f(other.id, "sha256", other.sha256), f(canon.id, "sha256", canon.sha256)],
        },
        score: 1,
      });
    }
  }
  return out;
}

/**
 * The context a created_near link is scoped to: same device; or same non-generic software; or
 * generic software combined with the same non-generic author (a second signal, ADR-003).
 */
export function temporalContext(x: LinkFile): { key: string; field: string; value: string } | null {
  if (x.device_key)
    return { key: `device:${x.device_key}`, field: "camera", value: x.device_raw ?? x.device_key };
  if (x.software_key && !x.software_generic)
    return {
      key: `software:${x.software_key}`,
      field: "software",
      value: x.software_raw ?? x.software_key,
    };
  if (x.software_key && x.author_key && !x.author_generic)
    return {
      key: `software+author:${x.software_key}|${x.author_key}`,
      field: "software+author",
      value: `${x.software_raw ?? x.software_key} / ${x.author_raw ?? x.author_key}`,
    };
  return null;
}

/**
 * Files created within `windowMinutes` of each other in the same context. Within a context, files
 * are sorted by creation time and each is linked to the next one inside the window (a chain), which
 * keeps the edge count linear instead of quadratic for busy contexts.
 */
export function temporalEdges(
  files: LinkFile[],
  opts: LinkOptions = DEFAULT_LINK_OPTIONS,
): EdgeDraft[] {
  const groups = new Map<
    string,
    { ctx: NonNullable<ReturnType<typeof temporalContext>>; files: LinkFile[] }
  >();
  for (const x of files) {
    if (!x.created_at) continue;
    const ctx = temporalContext(x);
    if (!ctx) continue;
    const g = groups.get(ctx.key) ?? { ctx, files: [] };
    g.files.push(x);
    groups.set(ctx.key, g);
  }
  const out: EdgeDraft[] = [];
  for (const { ctx, files: g } of groups.values()) {
    if (g.length < 2) continue;
    const sorted = [...g].sort(
      (a, b) => Date.parse(a.created_at!) - Date.parse(b.created_at!) || a.id - b.id,
    );
    for (let i = 0; i + 1 < sorted.length; i++) {
      const a = sorted[i]!;
      const b = sorted[i + 1]!;
      if (a.sha256 === b.sha256) continue; // already a duplicate edge
      const gap = minutesBetween(a.created_at!, b.created_at!);
      if (gap > opts.windowMinutes) continue;
      out.push({
        src_type: "file",
        src_key: String(a.id),
        dst_type: "file",
        dst_key: String(b.id),
        rule: "created_near",
        generic: false,
        evidence: {
          fields: [
            f(a.id, "created_at", a.created_at!),
            f(b.id, "created_at", b.created_at!),
            f(a.id, ctx.field, ctx.value),
            f(b.id, ctx.field, ctx.value),
          ],
          detail: { gap_minutes: Math.round(gap * 10) / 10, context: ctx.key.split(":")[0] },
        },
        score: 1 - gap / (opts.windowMinutes + 1),
      });
    }
  }
  return out;
}

/** Number of file<->file edges a naive design would create by linking every pair sharing a hub. */
export function allPairsEdgeCount(files: LinkFile[], includeGeneric = false): number {
  const hubs = new Map<string, number>();
  const bump = (k: string) => hubs.set(k, (hubs.get(k) ?? 0) + 1);
  for (const x of files) {
    if (x.author_key && (includeGeneric || !x.author_generic)) bump(`p:${x.author_key}`);
    if (x.lmb_key && x.lmb_key !== x.author_key && (includeGeneric || !x.lmb_generic))
      bump(`p:${x.lmb_key}`);
    if (x.software_key && (includeGeneric || !x.software_generic)) bump(`s:${x.software_key}`);
    if (x.device_key) bump(`d:${x.device_key}`);
  }
  let total = 0;
  for (const n of hubs.values()) total += (n * (n - 1)) / 2;
  return total;
}
