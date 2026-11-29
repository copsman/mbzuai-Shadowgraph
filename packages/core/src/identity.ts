import type { NormalizedName } from "./names";
import { loginParts } from "./names";
import { jaroWinkler } from "./similarity";

/** Blocking keys: names are only compared when they share a key (ADR-004). */
export function blockingKeys(n: NormalizedName): string[] {
  const keys = new Set<string>();
  if (n.isOrganization) return [];
  if (n.surname && n.surname.length >= 2) keys.add(`s:${n.surname}`);
  if (n.tokens.length === 1) {
    const lp = loginParts(n.norm);
    if (lp) {
      keys.add(`s:${lp.rest}`); // "jsmith" -> "smith"
      keys.add(`s:${n.norm.slice(0, -1)}`); // "smithj" -> "smith"
    }
  }
  return [...keys];
}

export interface CandidatePair<T> {
  a: T;
  b: T;
  key: string;
}

/**
 * Produces candidate pairs that share a blocking key. Oversized blocks (> maxBlock names) are
 * split further by first initial to keep the number of comparisons tractable.
 */
export function candidatePairs<T>(
  items: T[],
  nameOf: (t: T) => NormalizedName,
  idOf: (t: T) => string | number,
  maxBlock = 60,
): CandidatePair<T>[] {
  const blocks = new Map<string, T[]>();
  for (const it of items) {
    for (const k of blockingKeys(nameOf(it))) {
      const list = blocks.get(k) ?? [];
      list.push(it);
      blocks.set(k, list);
    }
  }
  const seen = new Set<string>();
  const out: CandidatePair<T>[] = [];
  for (const [key, members] of [...blocks.entries()].sort(([x], [y]) => (x < y ? -1 : 1))) {
    if (members.length < 2) continue;
    const groups =
      members.length > maxBlock
        ? [...groupBy(members, (m) => nameOf(m).firstInitial ?? nameOf(m).norm[0] ?? "?").values()]
        : [members];
    for (const g of groups) {
      for (let i = 0; i < g.length; i++) {
        for (let j = i + 1; j < g.length; j++) {
          const [x, y] = [idOf(g[i]!), idOf(g[j]!)].sort((p, q) =>
            String(p) < String(q) ? -1 : 1,
          );
          const pk = `${x}|${y}`;
          if (x === y || seen.has(pk)) continue;
          seen.add(pk);
          out.push({ a: g[i]!, b: g[j]!, key });
        }
      }
    }
  }
  return out;
}

function groupBy<T>(xs: T[], f: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) {
    const k = f(x);
    m.set(k, [...(m.get(k) ?? []), x]);
  }
  return m;
}

/**
 * Rule + string-similarity baseline for "same person" (the comparison point for the AI models).
 * Thresholds were fixed a priori (not tuned on the evaluation labels).
 */
export function baselineSamePerson(
  a: NormalizedName,
  b: NormalizedName,
): { same: boolean; score: number } {
  const score = jaroWinkler(a.norm, b.norm);
  if (a.norm === b.norm) return { same: true, score: 1 };
  if (score >= 0.94) return { same: true, score };
  const aGiven = a.tokens.slice(0, -1);
  const bGiven = b.tokens.slice(0, -1);
  if (a.surname && a.surname === b.surname && aGiven.length && bGiven.length) {
    const ga = aGiven[0]!;
    const gb = bGiven[0]!;
    const compatible = ga === gb || ((ga.length === 1 || gb.length === 1) && ga[0] === gb[0]);
    return { same: compatible, score };
  }
  // login vs full name: "jsmith" ~ "john smith"
  const login = a.tokens.length === 1 ? a : b.tokens.length === 1 ? b : null;
  const full = login === a ? b : a;
  if (login && full.tokens.length >= 2 && full.surname) {
    const first = full.tokens[0]![0]!;
    if (login.norm === first + full.surname || login.norm === full.surname + first)
      return { same: true, score };
  }
  return { same: false, score };
}
