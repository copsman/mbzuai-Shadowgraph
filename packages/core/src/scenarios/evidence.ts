/**
 * Shared scoring for investigation scenarios (US-20 – US-23). Every lead keeps the evidence items that produced its
 * score. Items combine with a noisy-OR (score = 1 − Π(1 − wᵢ)), so a score is in [0, 1], never drops when evidence
 * is added, and one strong item (an identical file) outweighs many weak ones.
 */
export interface EvidenceItem {
  kind: string;
  weight: number;
  text: string;
  /** what the evidence points at, e.g. "file:12" */
  ref?: string;
}

export function noisyOr(weights: number[]): number {
  let miss = 1;
  for (const w of weights) miss *= 1 - Math.min(1, Math.max(0, w));
  return Math.round((1 - miss) * 1000) / 1000;
}

export interface Lead<T> {
  item: T;
  score: number;
  evidence: EvidenceItem[];
}

/**
 * Collects evidence per key and ranks keys by combined score. Ties: more evidence, then `tie(item)` (for people:
 * the name, because identity ids change when the graph is rebuilt), then the key.
 */
export class EvidenceBoard<T> {
  private map = new Map<string, { item: T; evidence: EvidenceItem[] }>();

  constructor(private readonly tie: (item: T) => string = () => "") {}

  add(key: string, item: T, e: EvidenceItem) {
    const cur = this.map.get(key) ?? { item, evidence: [] };
    // the same kind of evidence about the same thing counts once (its strongest weight)
    const same = cur.evidence.findIndex((x) => x.kind === e.kind && x.ref === e.ref);
    if (same >= 0) {
      if (e.weight > cur.evidence[same]!.weight) cur.evidence[same] = e;
    } else cur.evidence.push(e);
    this.map.set(key, cur);
  }

  ranked(limit = 50): Lead<T>[] {
    return [...this.map.entries()]
      .map(([key, v]) => ({
        key,
        item: v.item,
        score: noisyOr(v.evidence.map((e) => e.weight)),
        evidence: [...v.evidence].sort(
          (a, b) =>
            b.weight - a.weight || a.kind.localeCompare(b.kind) || a.text.localeCompare(b.text),
        ),
      }))
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.evidence.length - a.evidence.length ||
          this.tie(a.item).localeCompare(this.tie(b.item)) ||
          a.key.localeCompare(b.key),
      )
      .slice(0, limit)
      .map(({ key: _key, ...rest }) => rest);
  }
}

const STOP = new Set(
  "the and for with from that this into over under about of to in on at by an a or as is are be was were it its final draft copy document report page untitled microsoft word powerpoint presentation slide".split(
    " ",
  ),
);

/** Significant words of a title (≥ 4 letters, not stop words), for "similar title" search and scoring. */
export function titleWords(title: string | null | undefined): string[] {
  if (!title) return [];
  const words = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w));
  return [...new Set(words)].slice(0, 12);
}

/** Overlap of significant title words (Jaccard), in [0, 1]. */
export function titleSimilarity(
  a: string | null | undefined,
  b: string | null | undefined,
): number {
  const A = new Set(titleWords(a));
  const B = new Set(titleWords(b));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

/** Minutes between two dates; null when either is missing or invalid. */
export function gapMinutes(
  a: string | Date | null | undefined,
  b: string | Date | null | undefined,
): number | null {
  if (!a || !b) return null;
  const x = new Date(a).getTime();
  const y = new Date(b).getTime();
  return Number.isFinite(x) && Number.isFinite(y) ? Math.abs(x - y) / 60_000 : null;
}
