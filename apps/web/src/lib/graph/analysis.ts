import Graph from "graphology";
import louvain from "graphology-communities-louvain";
import betweennessCentrality from "graphology-metrics/centrality/betweenness";

/** Client-side link analysis for the workspace (US-14, US-16): pure functions over graphology graphs. */

export interface WNode {
  id: string;
  type: string;
  label: string;
  generic: boolean;
  ref: number;
  created_at?: string | null;
  kind?: string | null;
  org?: string | null;
  identity?: number | null;
}
export interface WEdge {
  id: string;
  source: string;
  target: string;
  rule: string;
  generic: boolean;
  edge_id: number | null;
  evidence?: unknown;
}

export interface Filters {
  rules: Set<string>;
  types: Set<string>;
  showGeneric: boolean;
  years: [number, number] | null;
  includeUndated: boolean;
  hidden: Set<string>;
}

export const NODE_TYPES = ["file", "person", "software", "device"] as const;
export const RULES = [
  "authored_by",
  "last_modified_by",
  "created_with",
  "captured_with",
  "duplicate_of",
  "created_near",
  "same_person",
] as const;

export function defaultFilters(): Filters {
  return {
    rules: new Set(RULES),
    types: new Set(NODE_TYPES),
    showGeneric: false,
    years: null,
    includeUndated: true,
    hidden: new Set(),
  };
}

/** Deterministic pseudo-random numbers so communities do not change between renders. */
export function seededRandom(seed = 42): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildGraph(nodes: Iterable<WNode>, edges: Iterable<WEdge>): Graph {
  const g = new Graph({ type: "undirected", multi: true, allowSelfLoops: false });
  for (const n of nodes) if (!g.hasNode(n.id)) g.addNode(n.id, { ...n });
  for (const e of edges)
    if (g.hasNode(e.source) && g.hasNode(e.target) && e.source !== e.target && !g.hasEdge(e.id))
      g.addEdgeWithKey(e.id, e.source, e.target, { ...e });
  return g;
}

export function fileYear(n: Pick<WNode, "created_at">): number | null {
  const y = n.created_at ? Number(String(n.created_at).slice(0, 4)) : NaN;
  return Number.isFinite(y) && y >= 1985 && y <= 2010 ? y : null;
}

export function yearRange(nodes: Iterable<WNode>): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const n of nodes) {
    if (n.type !== "file") continue;
    const y = fileYear(n);
    if (y === null) continue;
    lo = Math.min(lo, y);
    hi = Math.max(hi, y);
  }
  return lo === Infinity ? null : [lo, hi];
}

/** What the filters leave visible. Hubs left without any visible link are hidden too (except the selection). */
export function visibleSets(
  nodes: Map<string, WNode>,
  edges: Map<string, WEdge>,
  f: Filters,
  keep: Set<string> = new Set(),
) {
  const nodeOk = (n: WNode) => {
    if (f.hidden.has(n.id) || !f.types.has(n.type)) return false;
    if (n.generic && !f.showGeneric) return false;
    if (n.type === "file" && f.years) {
      const y = fileYear(n);
      if (y === null) return f.includeUndated;
      if (y < f.years[0] || y > f.years[1]) return false;
    }
    return true;
  };
  const vn = new Set([...nodes.values()].filter(nodeOk).map((n) => n.id));
  const ve = new Set(
    [...edges.values()]
      .filter(
        (e) =>
          f.rules.has(e.rule) &&
          (f.showGeneric || !e.generic) &&
          vn.has(e.source) &&
          vn.has(e.target),
      )
      .map((e) => e.id),
  );
  const linked = new Set([...ve].flatMap((id) => [edges.get(id)!.source, edges.get(id)!.target]));
  for (const id of [...vn]) {
    const n = nodes.get(id)!;
    if (n.type !== "file" && !linked.has(id) && !keep.has(id) && edges.size > 0) vn.delete(id);
  }
  return { nodes: vn, edges: ve };
}

export interface Analysis {
  communities: Record<string, number>;
  communitySizes: [number, number][];
  degree: Record<string, number>;
  betweenness: Record<string, number>;
}

/** Louvain communities (seeded), degree and normalised betweenness on the visible graph. */
export function analyse(g: Graph): Analysis {
  const degree: Record<string, number> = {};
  g.forEachNode((n) => (degree[n] = g.degree(n)));
  let communities: Record<string, number> = {};
  if (g.size > 0) communities = louvain(g, { rng: seededRandom(7) });
  else g.forEachNode((n, i) => (communities[n] = Number(i) || 0));
  // renumber by size so the largest group is 0 (stable colours)
  const sizes = new Map<number, number>();
  for (const c of Object.values(communities)) sizes.set(c, (sizes.get(c) ?? 0) + 1);
  const order = [...sizes].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([c]) => c);
  const remap = new Map(order.map((c, i) => [c, i]));
  communities = Object.fromEntries(Object.entries(communities).map(([n, c]) => [n, remap.get(c)!]));
  const communitySizes = order.map((c, i) => [i, sizes.get(c)!] as [number, number]);
  let betweenness: Record<string, number> = {};
  if (g.order > 2 && g.order <= 1500) {
    const raw = betweennessCentrality(g, { normalized: false });
    const max = Math.max(1e-9, ...Object.values(raw));
    betweenness = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v / max]));
  } else g.forEachNode((n) => (betweenness[n] = 0));
  return { communities, communitySizes, degree, betweenness };
}

/** The k nodes that bridge groups most (highest betweenness, ignoring near-zero values). */
export function topBrokers(a: Analysis, nodes: Map<string, WNode>, k = 5) {
  return Object.entries(a.betweenness)
    .filter(([id, v]) => v > 0.05 && nodes.has(id))
    .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))
    .slice(0, k)
    .map(([id, v]) => ({ node: nodes.get(id)!, score: v }));
}

/** Serialisable snapshot of the workspace (export as JSON). */
export function exportJson(
  nodes: Map<string, WNode>,
  edges: Map<string, WEdge>,
  visible: { nodes: Set<string>; edges: Set<string> },
  a?: Analysis,
) {
  return JSON.stringify(
    {
      exported_at: new Date().toISOString(),
      note: "Shadowgraph link-analysis export. Links are leads to verify, not conclusions.",
      nodes: [...visible.nodes].map((id) => ({
        ...nodes.get(id)!,
        group: a?.communities[id] ?? null,
      })),
      edges: [...visible.edges].map((id) => edges.get(id)!),
    },
    null,
    2,
  );
}
