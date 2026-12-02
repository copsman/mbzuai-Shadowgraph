/** Person footprint (US-22): activity per month and collaborators, from a person's files. */
export function monthlyActivity(
  dates: (string | null | undefined)[],
): { month: string; files: number }[] {
  const counts = new Map<string, number>();
  for (const d of dates) {
    if (!d) continue;
    const y = Number(String(d).slice(0, 4));
    if (!(y >= 1985 && y <= 2010)) continue;
    const m = String(d).slice(0, 7);
    counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, files]) => ({ month, files }));
}

export interface CollabLink {
  identity_id: number;
  name: string;
  kind: "edited_their_file" | "they_edited" | "same_work_session";
  file_id: number;
}

/** Collaborators ranked by number of shared files; each lists how they are connected. */
export function collaborators(links: CollabLink[], limit = 15) {
  const by = new Map<
    number,
    { identity_id: number; name: string; files: Set<number>; kinds: Set<string> }
  >();
  for (const l of links) {
    const c = by.get(l.identity_id) ?? {
      identity_id: l.identity_id,
      name: l.name,
      files: new Set(),
      kinds: new Set(),
    };
    c.files.add(l.file_id);
    c.kinds.add(l.kind);
    by.set(l.identity_id, c);
  }
  return [...by.values()]
    .map((c) => ({
      identity_id: c.identity_id,
      name: c.name,
      shared_files: c.files.size,
      how: [...c.kinds].sort(),
    }))
    .sort((a, b) => b.shared_files - a.shared_files || a.name.localeCompare(b.name))
    .slice(0, limit);
}
