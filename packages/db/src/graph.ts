import { shortestPaths, type Step } from "@sg/core";
import type { Sql } from "./client";
import type { GraphEdge, GraphNode } from "./queries";

/** Link-analysis workspace queries (US-14, US-15, US-19). Node keys are "<type>:<id>". */

export interface WorkspaceNode extends GraphNode {
  created_at?: string | null;
  kind?: string | null;
  org?: string | null;
  identity?: number | null;
}
export interface WorkspaceEdge extends GraphEdge {
  evidence?: unknown;
}

const NODE_TYPES = new Set(["file", "person", "software", "device"]);
export const parseKey = (k: string) => {
  const m = /^(file|person|software|device|identity):(\d+)$/.exec(k);
  return m ? { type: m[1]!, id: Number(m[2]) } : null;
};
const key = (t: string, i: number | string) => `${t}:${i}`;
const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : d ? String(d) : null);

/** Labels and attributes for a set of node keys (unknown keys are skipped). */
export async function nodeInfo(sql: Sql, keys: string[]): Promise<Map<string, WorkspaceNode>> {
  const byType = new Map<string, number[]>();
  for (const k of new Set(keys)) {
    const p = parseKey(k);
    if (p && NODE_TYPES.has(p.type)) byType.set(p.type, [...(byType.get(p.type) ?? []), p.id]);
  }
  const out = new Map<string, WorkspaceNode>();
  for (const [type, ids] of byType) {
    if (type === "file") {
      const rows = await sql<
        {
          id: number;
          label: string;
          created_at: Date | null;
          kind: string | null;
          org: string | null;
        }[]
      >`
        select id::int, coalesce(left(title, 60), file_name) as label, created_at, file_type as kind, company as org
        from files where id = any(${ids})`;
      for (const r of rows)
        out.set(key(type, r.id), {
          id: key(type, r.id),
          type,
          ref: r.id,
          label: r.label,
          generic: false,
          created_at: iso(r.created_at),
          kind: r.kind,
          org: r.org,
        });
    } else if (type === "person") {
      const rows = await sql<
        { id: number; label: string; generic: boolean; identity: number | null }[]
      >`
        select id::int, display_name as label, is_generic as generic, identity_id::int as identity from persons where id = any(${ids})`;
      for (const r of rows)
        out.set(key(type, r.id), {
          id: key(type, r.id),
          type,
          ref: r.id,
          label: r.label,
          generic: r.generic,
          identity: r.identity,
        });
    } else if (type === "software") {
      const rows = await sql<{ id: number; label: string; generic: boolean }[]>`
        select id::int, display_name as label, is_generic as generic from software where id = any(${ids})`;
      for (const r of rows)
        out.set(key(type, r.id), {
          id: key(type, r.id),
          type,
          ref: r.id,
          label: r.label,
          generic: r.generic,
        });
    } else {
      const rows = await sql<{ id: number; label: string }[]>`
        select id::int, trim(make || ' ' || model) as label from devices where id = any(${ids})`;
      for (const r of rows)
        out.set(key(type, r.id), {
          id: key(type, r.id),
          type,
          ref: r.id,
          label: r.label,
          generic: false,
        });
    }
  }
  return out;
}

type EdgeRow = {
  id: number;
  src_type: string;
  src_id: number;
  dst_type: string;
  dst_id: number;
  rule: string;
  generic: boolean;
};
const toEdge = (e: EdgeRow): WorkspaceEdge => ({
  id: `e${e.id}`,
  source: key(e.src_type, e.src_id),
  target: key(e.dst_type, e.dst_id),
  rule: e.rule,
  generic: e.generic,
  edge_id: e.id,
});
const samePersonEdge = (a: number, b: number): WorkspaceEdge => {
  const [x, y] = a < b ? [a, b] : [b, a];
  return {
    id: `same:${x}-${y}`,
    source: key("person", x),
    target: key("person", y),
    rule: "same_person",
    generic: false,
    edge_id: null,
  };
};

/** Identity → its person keys; other keys pass through. */
export async function resolveKeys(sql: Sql, keys: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const k of keys) {
    const p = parseKey(k);
    if (!p) continue;
    if (p.type === "identity") {
      const rows = await sql<
        { id: number }[]
      >`select id::int from persons where identity_id = ${p.id} order by file_count desc, id`;
      out.push(...rows.map((r) => key("person", r.id)));
    } else out.push(k);
  }
  return [...new Set(out)];
}

async function siblings(sql: Sql, personIds: number[]) {
  if (!personIds.length) return [];
  return sql<{ a: number; b: number }[]>`
    select p.id::int as a, q.id::int as b from persons p
    join persons q on q.identity_id = p.identity_id and q.id <> p.id
    where p.id = any(${personIds}) and p.identity_id is not null`;
}

/**
 * One hop around each key: up to `cap` links per node (generic links only when asked), name variants of the same
 * person, and how many links were left out ("+N more").
 */
export async function expandNodes(
  sql: Sql,
  keys: string[],
  opts: { includeGeneric?: boolean; cap?: number } = {},
): Promise<{ nodes: WorkspaceNode[]; edges: WorkspaceEdge[]; more: Record<string, number> }> {
  const cap = Math.min(Math.max(opts.cap ?? 25, 1), 200);
  const starts = (await resolveKeys(sql, keys)).slice(0, 20);
  const edges = new Map<string, WorkspaceEdge>();
  const more: Record<string, number> = {};
  for (const k of starts) {
    const p = parseKey(k)!;
    const rows = await sql<(EdgeRow & { total: number })[]>`
      select id::int, src_type, src_id::int, dst_type, dst_id::int, rule, generic, count(*) over ()::int as total from edges
      where ((src_type = ${p.type} and src_id = ${p.id}) or (dst_type = ${p.type} and dst_id = ${p.id}))
        ${opts.includeGeneric ? sql`` : sql`and not generic`}
      order by (rule in ('duplicate_of', 'created_near')) desc, id limit ${cap}`;
    for (const r of rows) edges.set(`e${r.id}`, toEdge(r));
    const total = rows[0]?.total ?? 0;
    if (total > rows.length) more[k] = total - rows.length;
  }
  const persons = starts
    .map(parseKey)
    .filter((p) => p!.type === "person")
    .map((p) => p!.id);
  for (const s of await siblings(sql, persons)) {
    const e = samePersonEdge(s.a, s.b);
    edges.set(e.id, e);
  }
  const info = await nodeInfo(sql, [
    ...starts,
    ...[...edges.values()].flatMap((e) => [e.source, e.target]),
  ]);
  const valid = [...edges.values()].filter((e) => info.has(e.source) && info.has(e.target));
  return { nodes: [...info.values()], edges: valid, more };
}

/** Neighbour function for path finding: database edges plus "same person" links between name variants. */
export function graphNeighbors(sql: Sql, opts: { includeGeneric?: boolean } = {}) {
  return async (keys: string[]): Promise<Map<string, Step[]>> => {
    const out = new Map<string, Step[]>(keys.map((k) => [k, []]));
    const byType = new Map<string, number[]>();
    for (const k of keys) {
      const p = parseKey(k);
      if (p && NODE_TYPES.has(p.type)) byType.set(p.type, [...(byType.get(p.type) ?? []), p.id]);
    }
    for (const [type, ids] of byType) {
      const rows = await sql<EdgeRow[]>`
        select id::int, src_type, src_id::int, dst_type, dst_id::int, rule, generic from edges
        where ((src_type = ${type} and src_id = any(${ids})) or (dst_type = ${type} and dst_id = any(${ids})))
          ${opts.includeGeneric ? sql`` : sql`and not generic`}`;
      for (const r of rows) {
        const a = key(r.src_type, r.src_id);
        const b = key(r.dst_type, r.dst_id);
        if (out.has(a)) out.get(a)!.push({ node: b, edge: `e${r.id}` });
        if (out.has(b) && a !== b) out.get(b)!.push({ node: a, edge: `e${r.id}` });
      }
    }
    for (const s of await siblings(sql, byType.get("person") ?? [])) {
      out
        .get(key("person", s.a))
        ?.push({ node: key("person", s.b), edge: samePersonEdge(s.a, s.b).id });
    }
    return out;
  };
}

/** Shortest evidence paths between two nodes (≤ maxHops, generic links excluded by default) with full details. */
export async function findPaths(
  sql: Sql,
  from: string,
  to: string,
  opts: { maxHops?: number; maxPaths?: number; includeGeneric?: boolean; maxVisited?: number } = {},
) {
  const [a, b] = await Promise.all([resolveKeys(sql, [from]), resolveKeys(sql, [to])]);
  const search = await shortestPaths(a, b, graphNeighbors(sql, opts), {
    maxHops: Math.min(opts.maxHops ?? 4, 6),
    maxPaths: Math.min(opts.maxPaths ?? 3, 10),
    maxVisited: opts.maxVisited ?? 20_000,
  });
  const nodeKeys = search.paths.flatMap((p) => p.nodes);
  const edgeIds = [...new Set(search.paths.flatMap((p) => p.edges))];
  const dbIds = edgeIds.filter((e) => e.startsWith("e")).map((e) => Number(e.slice(1)));
  const rows = dbIds.length
    ? await sql<(EdgeRow & { evidence: unknown })[]>`
        select id::int, src_type, src_id::int, dst_type, dst_id::int, rule, generic, evidence from edges where id = any(${dbIds})`
    : [];
  const edges = new Map<string, WorkspaceEdge>(
    rows.map((r) => [`e${r.id}`, { ...toEdge(r), evidence: r.evidence }]),
  );
  for (const id of edgeIds.filter((e) => e.startsWith("same:"))) {
    const [x, y] = id.slice(5).split("-").map(Number);
    edges.set(id, samePersonEdge(x!, y!));
  }
  const info = await nodeInfo(sql, nodeKeys);
  return {
    hops: search.hops,
    truncated: search.truncated,
    visited: search.visited,
    paths: search.paths.map((p) => ({
      nodes: p.nodes.map((k) => info.get(k)).filter((n): n is WorkspaceNode => !!n),
      edges: p.edges.map((e) => edges.get(e)).filter((e): e is WorkspaceEdge => !!e),
    })),
  };
}

export interface ReviewItem {
  a: { id: number; name: string; norm: string; file_count: number; identity: number | null };
  b: { id: number; name: string; norm: string; file_count: number; identity: number | null };
  p_same: number | null;
  source: string;
  detail: unknown;
}

/** Uncertain merges ("review" band of the latest identity run) that nobody has judged yet. */
export async function reviewQueue(sql: Sql, opts: { limit?: number; offset?: number } = {}) {
  const limit = Math.min(opts.limit ?? 20, 100);
  const offset = Math.max(opts.offset ?? 0, 0);
  const [latest] = await sql<
    { source: string }[]
  >`select source from identity_decisions order by created_at desc, id desc limit 1`;
  if (!latest) return { total: 0, items: [] as ReviewItem[] };
  const base = sql`
    from identity_decisions d
    join persons pa on pa.id = d.person_a
    join persons pb on pb.id = d.person_b
    where d.source = ${latest.source} and d.decision = 'review'
      and not exists (select 1 from identity_feedback f
                      where f.name_a = least(pa.name_norm, pb.name_norm) and f.name_b = greatest(pa.name_norm, pb.name_norm))`;
  const [count] = await sql<{ n: number }[]>`select count(*)::int as n ${base}`;
  const rows = await sql<
    {
      a_id: number;
      a_name: string;
      a_norm: string;
      a_files: number;
      a_identity: number | null;
      b_id: number;
      b_name: string;
      b_norm: string;
      b_files: number;
      b_identity: number | null;
      p_same: number | null;
      detail: unknown;
    }[]
  >`select pa.id::int as a_id, pa.display_name as a_name, pa.name_norm as a_norm, pa.file_count as a_files, pa.identity_id::int as a_identity,
           pb.id::int as b_id, pb.display_name as b_name, pb.name_norm as b_norm, pb.file_count as b_files, pb.identity_id::int as b_identity,
           d.p_same, d.detail
    ${base} order by abs(coalesce(d.p_same, 0.5) - 0.5), pa.file_count + pb.file_count desc, d.id limit ${limit} offset ${offset}`;
  return {
    total: count!.n,
    items: rows.map((r) => ({
      a: {
        id: r.a_id,
        name: r.a_name,
        norm: r.a_norm,
        file_count: r.a_files,
        identity: r.a_identity,
      },
      b: {
        id: r.b_id,
        name: r.b_name,
        norm: r.b_norm,
        file_count: r.b_files,
        identity: r.b_identity,
      },
      p_same: r.p_same,
      source: latest.source,
      detail: r.detail,
    })),
  };
}

/** Records (or changes) a person's verdict on a pair of name values. */
export async function saveIdentityFeedback(
  sql: Sql,
  f: {
    a: string;
    b: string;
    verdict: "same" | "different";
    user_ref?: string | null;
    note?: string | null;
  },
) {
  const [x, y] = f.a < f.b ? [f.a, f.b] : [f.b, f.a];
  if (x === y) throw new Error("a pair needs two different names");
  const [row] = await sql<{ id: number }[]>`
    insert into identity_feedback (name_a, name_b, verdict, user_ref, note)
    values (${x}, ${y}, ${f.verdict}, ${f.user_ref ?? null}, ${f.note ?? null})
    on conflict (name_a, name_b) do update set verdict = excluded.verdict, user_ref = excluded.user_ref,
      note = excluded.note, created_at = now()
    returning id::int`;
  return row!.id;
}

export async function identityFeedback(sql: Sql) {
  return sql<{ name_a: string; name_b: string; verdict: "same" | "different" }[]>`
    select name_a, name_b, verdict from identity_feedback order by id`;
}

/**
 * The subgraph induced by a set of node keys, re-read from the database (AI features never trust labels sent by
 * the browser). Every stored edge has a file at one end, so edges are found from the files in the set.
 */
export async function subgraph(sql: Sql, keys: string[], opts: { includeGeneric?: boolean } = {}) {
  const set = new Set(keys.filter((k) => parseKey(k) && !k.startsWith("identity:")).slice(0, 400));
  const info = await nodeInfo(sql, [...set]);
  const fileIds = [...info.values()].filter((n) => n.type === "file").map((n) => n.ref);
  const rows = fileIds.length
    ? await sql<EdgeRow[]>`
        select id::int, src_type, src_id::int, dst_type, dst_id::int, rule, generic from edges
        where src_type = 'file' and src_id = any(${fileIds}) ${opts.includeGeneric ? sql`` : sql`and not generic`}
        order by id`
    : [];
  const edges = rows.map(toEdge).filter((e) => info.has(e.source) && info.has(e.target));
  const persons = [...info.values()].filter((n) => n.type === "person").map((n) => n.ref);
  for (const s of await siblings(sql, persons)) {
    const e = samePersonEdge(s.a, s.b);
    if (info.has(e.source) && info.has(e.target) && !edges.some((x) => x.id === e.id))
      edges.push(e);
  }
  return { nodes: [...info.values()], edges };
}
