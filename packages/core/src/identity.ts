import type { NormalizedName } from "./names";
import { loginParts, normalizeName } from "./names";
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

/** A person value that blocking compares: its id, raw display name and parsed name. */
export interface BlockedPerson {
  id: number;
  value: string;
  name: NormalizedName;
}

/**
 * Candidate pairs among person values (ADR-004), as `sg identities` and `sg sample` draw them. `persons` are the
 * non-generic persons in id order; values that do not parse as a name are skipped.
 */
export function personCandidatePairs(
  persons: readonly { id: number; display_name: string }[],
): CandidatePair<BlockedPerson>[] {
  const items = persons
    .map((p) => ({ id: p.id, value: p.display_name, name: normalizeName(p.display_name) }))
    .filter((p): p is BlockedPerson => p.name !== null);
  return candidatePairs(
    items,
    (x) => x.name,
    (x) => x.id,
  );
}

/** One file where a person value appears, as context for an identity decision. */
export interface PersonFileContext {
  title: string | null;
  company: string | null;
  software: string | null;
  year: number | null;
}

/** Short context string for a person value: title / organization / software / year of one file. */
export function describeFileContext(f: PersonFileContext): string {
  const parts = [
    f.title && `title "${f.title.slice(0, 80)}"`,
    f.company && `organization ${f.company}`,
    f.software && `software ${f.software}`,
    f.year && `year ${f.year}`,
  ].filter(Boolean);
  return parts.join(", ") || "no other metadata";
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

export interface NameFacts {
  given_names: string[];
  initials: string[];
  family_name: string | null;
  is_login: boolean;
}

/**
 * Facts code can state about a name (identity v2; TypeSafe skill: "state facts your code already knows").
 * For a single-token login, the reading is chosen relative to the other name's family name when possible
 * ("jsmith" vs "John Smith" -> initial j, family smith; "smithj" -> initial j, family smith).
 */
export function nameFacts(n: NormalizedName, otherFamily: string | null = null): NameFacts {
  if (n.tokens.length >= 2 && !n.isOrganization) {
    const given = n.tokens.slice(0, -1).filter((t) => /[a-z]/.test(t));
    return {
      given_names: given.filter((g) => g.length > 1),
      initials: [...new Set(given.map((g) => g[0]!))],
      family_name: n.surname,
      is_login: n.isEmailOrLogin,
    };
  }
  const tok = n.tokens[0] ?? "";
  const word = tok.replace(/\d+$/, "");
  if (otherFamily && word.length > otherFamily.length && word.endsWith(otherFamily))
    return {
      given_names: [],
      initials: [word.slice(0, word.length - otherFamily.length)[0]!],
      family_name: otherFamily,
      is_login: true,
    };
  if (otherFamily && word.length > otherFamily.length && word.startsWith(otherFamily))
    return {
      given_names: [],
      initials: [word.slice(otherFamily.length)[0]!],
      family_name: otherFamily,
      is_login: true,
    };
  if (otherFamily && word === otherFamily)
    return { given_names: [], initials: [], family_name: otherFamily, is_login: n.isEmailOrLogin };
  return { given_names: [], initials: [], family_name: null, is_login: n.isEmailOrLogin };
}

/** True when both names carry initials and none is shared (e.g. davisb vs wdavis, bjohnson vs William Johnson). */
export function initialsConflict(a: NameFacts, b: NameFacts): boolean {
  if (!a.initials.length || !b.initials.length) return false;
  if (a.family_name && b.family_name && a.family_name !== b.family_name) return false;
  return !a.initials.some((i) => b.initials.includes(i));
}
