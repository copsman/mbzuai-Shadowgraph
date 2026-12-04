import {
  checkFile,
  duplicateEdges,
  hubEdges,
  isGenericPerson,
  isGenericSoftware,
  normalizeName,
  temporalEdges,
  DEFAULT_LINK_OPTIONS,
  type EdgeDraft,
  type LinkFile,
  type LinkOptions,
} from "@sg/core";
import {
  linkInputFiles,
  writeGraph,
  type DeviceHub,
  type FlagRow,
  type PersonHub,
  type SoftwareHub,
  type Sql,
} from "@sg/db";

function tally<K>(m: Map<K, Map<string, number>>, key: K, raw: string) {
  const inner = m.get(key) ?? new Map<string, number>();
  inner.set(raw, (inner.get(raw) ?? 0) + 1);
  m.set(key, inner);
}
const mostCommon = (m: Map<string, number>) =>
  [...m.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]![0];

/**
 * Builds hub nodes, edges and consistency flags from the loaded files (ADR-001..003).
 * Rebuilds from scratch on every run (idempotent); the new graph replaces the old one in one transaction.
 */
export async function buildGraph(sql: Sql, opts: LinkOptions = DEFAULT_LINK_OPTIONS) {
  const files = await linkInputFiles(sql);
  const total = files.length;

  // ---- hub nodes -------------------------------------------------------------------------
  const personRaw = new Map<string, Map<string, number>>();
  const personFiles = new Map<string, Set<string>>();
  const personOrg = new Map<string, boolean>();
  const softwareFiles = new Map<string, number>();
  const deviceFiles = new Map<string, { make: string; model: string; n: number }>();
  const norms = new Map<string, { a: string | null; l: string | null }>();
  for (const f of files) {
    const a = normalizeName(f.author);
    const l = normalizeName(f.last_modified_by);
    norms.set(f.id, { a: a?.norm ?? null, l: l?.norm ?? null });
    for (const n of [a, l]) {
      if (!n) continue;
      tally(personRaw, n.norm, n.raw);
      personFiles.set(n.norm, (personFiles.get(n.norm) ?? new Set()).add(f.id));
      personOrg.set(n.norm, n.isOrganization);
    }
    if (f.software) softwareFiles.set(f.software, (softwareFiles.get(f.software) ?? 0) + 1);
    if (f.camera_make || f.camera_model) {
      const key = `${f.camera_make ?? ""}|${f.camera_model ?? ""}`;
      const d = deviceFiles.get(key) ?? {
        make: f.camera_make ?? "",
        model: f.camera_model ?? "",
        n: 0,
      };
      d.n++;
      deviceFiles.set(key, d);
    }
  }
  const personRows: PersonHub[] = [...personRaw.entries()].map(([norm, raws]) => {
    const fc = personFiles.get(norm)!.size;
    const g = isGenericPerson(norm, fc, total, personOrg.get(norm) ?? false);
    return {
      name_norm: norm,
      display_name: mostCommon(raws),
      variants: [...raws.keys()].slice(0, 20),
      is_generic: g.generic,
      generic_reason: g.reason,
      file_count: fc,
    };
  });
  const personGeneric = new Map(personRows.map((p) => [p.name_norm, p.is_generic]));
  const softwareRows: SoftwareHub[] = [...softwareFiles.entries()].map(([name, n]) => ({
    name_norm: name,
    display_name: name,
    is_generic: isGenericSoftware(n, total),
    file_count: n,
  }));
  const softwareGeneric = new Map(softwareRows.map((s) => [s.name_norm, s.is_generic]));
  const deviceRows: DeviceHub[] = [...deviceFiles.values()].map((d) => ({
    make: d.make,
    model: d.model,
    file_count: d.n,
  }));

  // ---- edges ---------------------------------------------------------------------------
  const linkFiles: LinkFile[] = files.map((f) => {
    const n = norms.get(f.id)!;
    const device =
      f.camera_make || f.camera_model ? `${f.camera_make ?? ""}|${f.camera_model ?? ""}` : null;
    return {
      id: Number(f.id),
      sha256: f.sha256,
      created_at: f.created_at ? f.created_at.toISOString() : null,
      author_key: n.a,
      author_raw: f.author,
      author_generic: n.a ? (personGeneric.get(n.a) ?? false) : false,
      lmb_key: n.l,
      lmb_raw: f.last_modified_by,
      lmb_generic: n.l ? (personGeneric.get(n.l) ?? false) : false,
      software_key: f.software,
      software_raw: f.software,
      software_generic: f.software ? (softwareGeneric.get(f.software) ?? false) : false,
      device_key: device,
      device_raw: device ? `${f.camera_make ?? ""} ${f.camera_model ?? ""}`.trim() : null,
    };
  });
  const drafts: EdgeDraft[] = [
    ...hubEdges(linkFiles),
    ...duplicateEdges(linkFiles),
    ...temporalEdges(linkFiles, opts),
  ];

  // ---- consistency flags -----------------------------------------------------------------
  const flagRows: FlagRow[] = files.flatMap((f) =>
    checkFile({
      created_at: f.created_at?.toISOString() ?? null,
      modified_at: f.modified_at?.toISOString() ?? null,
      software: f.software,
    }).map((fl) => ({
      file_id: Number(f.id),
      rule: fl.rule,
      detail: fl.detail,
      source: "rules",
    })),
  );

  await writeGraph(sql, {
    persons: personRows,
    software: softwareRows,
    devices: deviceRows,
    edges: drafts,
    flags: flagRows,
  });

  const byRule: Record<string, number> = {};
  for (const d of drafts) byRule[d.rule] = (byRule[d.rule] ?? 0) + 1;
  return {
    files: total,
    persons: personRows.length,
    persons_generic: personRows.filter((p) => p.is_generic).length,
    software: softwareRows.length,
    devices: deviceFiles.size,
    edges: drafts.length,
    edges_generic: drafts.filter((d) => d.generic).length,
    flags: flagRows.length,
    ...Object.fromEntries(Object.entries(byRule).map(([k, v]) => [`edges_${k}`, v])),
  };
}
