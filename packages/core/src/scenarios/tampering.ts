import { EvidenceBoard, titleWords, type Lead } from "./evidence";

/** Tampering / backdating check (US-23): files whose metadata contradicts itself, ranked with an explanation. */
export const TAMPER_WEIGHTS = {
  created_before_software_release: 0.7,
  modified_before_created: 0.45,
  date_after_collection: 0.4,
  software_type_mismatch: 0.35,
  version_sprawl: 0.15,
} as const;

const FLAG_TEXT: Record<string, string> = {
  created_before_software_release:
    "claims a creation date before its software existed (backdating?)",
  modified_before_created: "was modified before it was created",
  date_after_collection: "has a date after the collection was gathered",
};

/** Software families that only make one kind of file; a different file type with that software is suspicious. */
const FAMILIES: { re: RegExp; types: string[]; name: string }[] = [
  {
    re: /\b(powerpoint|impress|keynote)\b/,
    types: ["PPT", "PPTX", "PDF", "PPS"],
    name: "presentation software",
  },
  {
    re: /\b(excel|lotus 1 2 3|quattro|calc)\b/,
    types: ["XLS", "XLSX", "PDF", "CSV"],
    name: "spreadsheet software",
  },
  {
    re: /\b(photoshop|gimp|paint shop|acdsee|lightroom|picasa)\b/,
    types: ["JPEG", "JPG", "TIFF", "PNG", "GIF", "BMP", "PSD", "PDF"],
    name: "image software",
  },
];

export function softwareMismatch(fileType: string | null, software: string | null): string | null {
  if (!fileType || !software) return null;
  const sw = software.toLowerCase();
  const t = fileType.toUpperCase();
  for (const f of FAMILIES)
    if (f.re.test(sw) && !f.types.includes(t))
      return `${t} file made with ${f.name} (“${software}”)`;
  return null;
}

export interface TamperFile {
  id: number;
  file_name: string;
  title: string | null;
  file_type: string | null;
  software: string | null;
  sha256: string;
  flags: string[];
}

export function tamperingLeads(files: TamperFile[], limit = 100): Lead<TamperFile>[] {
  const board = new EvidenceBoard<TamperFile>();
  for (const f of files) {
    for (const rule of f.flags) {
      const w = TAMPER_WEIGHTS[rule as keyof typeof TAMPER_WEIGHTS];
      if (w) board.add(`file:${f.id}`, f, { kind: rule, weight: w, text: FLAG_TEXT[rule] ?? rule });
    }
    const mismatch = softwareMismatch(f.file_type, f.software);
    if (mismatch)
      board.add(`file:${f.id}`, f, {
        kind: "software_type_mismatch",
        weight: TAMPER_WEIGHTS.software_type_mismatch,
        text: mismatch,
      });
  }
  // version sprawl: several different files (different content) carrying the same title
  const byTitle = new Map<string, TamperFile[]>();
  for (const f of files) {
    const key = titleWords(f.title).join(" ");
    if (key.split(" ").length < 2) continue;
    byTitle.set(key, [...(byTitle.get(key) ?? []), f]);
  }
  for (const group of byTitle.values()) {
    const versions = new Set(group.map((g) => g.sha256)).size;
    if (versions < 3) continue;
    for (const f of group)
      board.add(`file:${f.id}`, f, {
        kind: "version_sprawl",
        weight: TAMPER_WEIGHTS.version_sprawl,
        text: `one of ${versions} different files titled “${f.title}”`,
      });
  }
  return board.ranked(limit);
}
