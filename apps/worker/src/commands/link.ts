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
import type { Sql } from "@sg/db";

interface FileRow {
  id: string;
  sha256: string;
  created_at: Date | null;
  modified_at: Date | null;
  author: string | null;
  last_modified_by: string | null;
  software: string | null;
  camera_make: string | null;
  camera_model: string | null;
}

function tally<K>(m: Map<K, Map<string, number>>, key: K, raw: string) {
  const inner = m.get(key) ?? new Map<string, number>();
  inner.set(raw, (inner.get(raw) ?? 0) + 1);
  m.set(key, inner);
}
const mostCommon = (m: Map<string, number>) =>
  [...m.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]![0];

/**
 * Builds hub nodes, edges and consistency flags from the loaded files (ADR-001..003).
 * Rebuilds from scratch on every run (idempotent).
 */
export async function buildGraph(sql: Sql, opts: LinkOptions = DEFAULT_LINK_OPTIONS) {
  const files = await sql<FileRow[]>`
    select id, sha256, created_at, modified_at, author, last_modified_by, software, camera_make, camera_model
    from files where extract_ok order by id`;
  const total = files.length;
  await sql`truncate edges, flags, identity_decisions restart identity`;
  await sql`update persons set identity_id = null`;
  await sql`truncate persons, identities, software, devices restart identity cascade`;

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
  const personRows = [...personRaw.entries()].map(([norm, raws]) => {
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
  const personId = new Map<string, number>();
  const personGeneric = new Map<string, boolean>();
  for (let i = 0; i < personRows.length; i += 1000) {
    const rows = await sql<{ id: string; name_norm: string; is_generic: boolean }[]>`
      insert into persons ${sql(personRows.slice(i, i + 1000) as never[])} returning id, name_norm, is_generic`;
    for (const r of rows) {
      personId.set(r.name_norm, Number(r.id));
      personGeneric.set(r.name_norm, r.is_generic);
    }
  }
  const softwareRows = [...softwareFiles.entries()].map(([name, n]) => ({
    name_norm: name,
    display_name: name,
    is_generic: isGenericSoftware(n, total),
    file_count: n,
  }));
  const softwareId = new Map<string, number>();
  const softwareGeneric = new Map<string, boolean>();
  for (let i = 0; i < softwareRows.length; i += 1000) {
    const rows = await sql<{ id: string; name_norm: string; is_generic: boolean }[]>`
      insert into software ${sql(softwareRows.slice(i, i + 1000) as never[])} returning id, name_norm, is_generic`;
    for (const r of rows) {
      softwareId.set(r.name_norm, Number(r.id));
      softwareGeneric.set(r.name_norm, r.is_generic);
    }
  }
  const deviceId = new Map<string, number>();
  if (deviceFiles.size) {
    const rows = await sql<{ id: string; make: string; model: string }[]>`
      insert into devices ${sql([...deviceFiles.values()].map((d) => ({ make: d.make, model: d.model, file_count: d.n })) as never[])}
      returning id, make, model`;
    for (const r of rows) deviceId.set(`${r.make}|${r.model}`, Number(r.id));
  }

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
  const idOf = (type: string, key: string): number => {
    if (type === "file") return Number(key);
    const m = type === "person" ? personId : type === "software" ? softwareId : deviceId;
    const id = m.get(key);
    if (id === undefined) throw new Error(`unknown ${type} node ${key}`);
    return id;
  };
  const edgeRows = drafts.map((d) => ({
    src_type: d.src_type,
    src_id: idOf(d.src_type, d.src_key),
    dst_type: d.dst_type,
    dst_id: idOf(d.dst_type, d.dst_key),
    rule: d.rule,
    generic: d.generic,
    evidence: sql.json(d.evidence as never),
    score: d.score ?? null,
  }));
  for (let i = 0; i < edgeRows.length; i += 2000) {
    await sql`insert into edges ${sql(edgeRows.slice(i, i + 2000) as never[])} on conflict do nothing`;
  }

  // ---- consistency flags -----------------------------------------------------------------
  const flagRows = files.flatMap((f) =>
    checkFile({
      created_at: f.created_at?.toISOString() ?? null,
      modified_at: f.modified_at?.toISOString() ?? null,
      software: f.software,
    }).map((fl) => ({
      file_id: Number(f.id),
      rule: fl.rule,
      detail: sql.json(fl.detail as never),
      source: "rules",
    })),
  );
  for (let i = 0; i < flagRows.length; i += 2000)
    await sql`insert into flags ${sql(flagRows.slice(i, i + 2000) as never[])}`;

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
