import { fold } from "./text";

/** Values that carry no identifying signal on their own (ADR-003). Extendable by configuration. */
export const GENERIC_PERSON_VALUES = new Set(
  [
    "administrator",
    "admin",
    "user",
    "owner",
    "default",
    "guest",
    "unknown",
    "author",
    "test",
    "temp",
    "staff",
    "preferred customer",
    "valued customer",
    "microsoft",
    "windows user",
    "any authorized user",
    "authorised user",
    "authorized user",
    "registered user",
    "licensed user",
    "employee",
    "intern",
    "ocio",
    "your name",
    "name",
    "me",
    "x",
    "a",
    "pc",
    "home",
    "office",
    "system",
    "root",
    "setup",
    "student",
  ].map(fold),
);

export interface GenericOptions {
  /** A value used on more than this share of files is treated as generic (e.g. an agency name). */
  maxShare: number;
  /** ...but only if it also appears on at least this many files. */
  minFiles: number;
}

export const DEFAULT_GENERIC_OPTIONS: GenericOptions = { maxShare: 0.01, minFiles: 50 };

export function isGenericPerson(
  norm: string,
  fileCount: number,
  totalFiles: number,
  isOrganization: boolean,
  opts: GenericOptions = DEFAULT_GENERIC_OPTIONS,
): { generic: boolean; reason: string | null } {
  if (GENERIC_PERSON_VALUES.has(norm)) return { generic: true, reason: "stoplist" };
  if (/^(user|admin|pc|owner)\s?\d*$/.test(norm))
    return { generic: true, reason: "stoplist-pattern" };
  if (isOrganization) return { generic: true, reason: "organization" };
  if (fileCount >= opts.minFiles && fileCount / Math.max(1, totalFiles) > opts.maxShare)
    return { generic: true, reason: "frequency" };
  return { generic: false, reason: null };
}

/** Software is generic when it is very common across the collection (e.g. "microsoft word 10"). */
export function isGenericSoftware(
  fileCount: number,
  totalFiles: number,
  opts: GenericOptions = DEFAULT_GENERIC_OPTIONS,
): boolean {
  return fileCount >= opts.minFiles && fileCount / Math.max(1, totalFiles) > opts.maxShare;
}
