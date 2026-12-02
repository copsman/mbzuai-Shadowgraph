import { clean, fold } from "./text";

export interface NormalizedName {
  raw: string;
  /** Canonical comparison key: given names then surname, lower-case, no punctuation. */
  norm: string;
  tokens: string[];
  surname: string | null;
  firstInitial: string | null;
  isEmailOrLogin: boolean;
  isOrganization: boolean;
}

const ORG_WORDS =
  /\b(department|dept|office|agency|bureau|division|administration|center|centre|service|services|inc|llc|ltd|corp|corporation|company|co|university|college|institute|council|commission|board|committee|program|programme|association|foundation|government|state|county|city|federal|national|us|usa|u s|epa|usda|noaa|nasa|census|staff|team|group|unit|branch|section|laboratory|lab|software|cdc|cms|fda|cder|cdrh|gao|gpo|hhs|nih|dod|doe|dot|hud|fema|osha|usgs|nps|irs|ssa|faa|fhwa|nist|nrc|ntsb|usps|usaid|ocio|webmaster|webteam)\b/;
const HONORIFICS = /\b(mr|mrs|ms|miss|dr|prof|sir|jr|sr|ii|iii|iv|phd|md|esq)\b/g;

/**
 * Normalizes a person-like metadata value ("Smith, John A.", "jsmith", "J. Smith", "john.smith@x.gov").
 * Pure and idempotent on its `norm` output (property-tested).
 */
export function normalizeName(value: unknown): NormalizedName | null {
  const raw = clean(value, 200);
  if (!raw) return null;
  let s = raw;
  const email = s.match(/^([^@\s]+)@[^@\s]+$/);
  let isEmailOrLogin = false;
  if (email) {
    s = email[1]!.replace(/[._-]+/g, " ");
    isEmailOrLogin = true;
  }
  if (/^[a-z0-9_.-]+$/i.test(s) && !/\s/.test(s) && s.length <= 24 && /[a-z]/i.test(s)) {
    isEmailOrLogin = true; // login-style token such as "jsmith" or "smith_j"
    s = s.replace(/[._-]+/g, " ");
  }
  // "Last, First Middle" -> "First Middle Last"
  const comma = s.match(/^([^,]+),\s*([^,]+)$/);
  if (comma && !ORG_WORDS.test(fold(s))) s = `${comma[2]} ${comma[1]}`;
  const f = fold(s).replace(HONORIFICS, " ").replace(/\s+/g, " ").trim();
  if (!f) return null;
  // A value that becomes a bare address only after cleaning ("jsmith@agency.gov !", "Mr jsmith@agency.gov") is
  // treated like that address, so normalizing a normalized name never changes it (property-tested).
  if (!email && /^[^@\s]+@[^@\s]+$/.test(f)) {
    const r = normalizeName(f);
    return r ? { ...r, raw } : null;
  }
  const tokens = f.split(" ").filter(Boolean);
  const isOrganization = ORG_WORDS.test(f) || tokens.length > 5;
  const alpha = tokens.filter((t) => /[a-z]/.test(t));
  const surname = !isOrganization && alpha.length > 0 ? alpha[alpha.length - 1]! : null;
  const firstInitial = !isOrganization && alpha.length > 1 ? alpha[0]![0]! : null;
  return {
    raw,
    norm: tokens.join(" "),
    tokens,
    surname,
    firstInitial,
    isEmailOrLogin,
    isOrganization,
  };
}

/** Splits a login like "jsmith" into candidate (initial, surname) = ("j","smith"). */
export function loginParts(norm: string): { initial: string; rest: string } | null {
  if (norm.includes(" ") || norm.length < 4) return null;
  return { initial: norm[0]!, rest: norm.slice(1) };
}
