/**
 * "How are A and B connected?" — bidirectional breadth-first search over an undirected graph whose
 * neighbours are fetched lazily (one database query per frontier). Returns up to `maxPaths` shortest
 * paths, never longer than `maxHops`, and stops early when `maxVisited` nodes have been seen.
 */
export interface Step {
  node: string;
  edge: string;
}
export type NeighborFn = (nodes: string[]) => Promise<Map<string, Step[]>>;

export interface PathResult {
  nodes: string[];
  edges: string[];
}

export interface PathSearch {
  paths: PathResult[];
  hops: number | null;
  visited: number;
  truncated: boolean;
}

interface Side {
  dist: Map<string, number>;
  parents: Map<string, Step[]>; // node -> [{node: previous node, edge}]
  frontier: string[];
  depth: number;
}

function side(starts: string[]): Side {
  return {
    dist: new Map(starts.map((s) => [s, 0])),
    parents: new Map(starts.map((s) => [s, []])),
    frontier: [...new Set(starts)],
    depth: 0,
  };
}

/** All chains from a start node to `node`, following parent links (at most `limit`). */
function chains(s: Side, node: string, limit: number): PathResult[] {
  const ps = s.parents.get(node) ?? [];
  if (!ps.length) return [{ nodes: [node], edges: [] }];
  const out: PathResult[] = [];
  for (const p of ps) {
    for (const c of chains(s, p.node, limit - out.length)) {
      out.push({ nodes: [...c.nodes, node], edges: [...c.edges, p.edge] });
      if (out.length >= limit) return out;
    }
  }
  return out;
}

export async function shortestPaths(
  from: string[],
  to: string[],
  neighbors: NeighborFn,
  opts: { maxHops?: number; maxPaths?: number; maxVisited?: number } = {},
): Promise<PathSearch> {
  const maxHops = opts.maxHops ?? 4;
  const maxPaths = opts.maxPaths ?? 3;
  const maxVisited = opts.maxVisited ?? 20_000;
  const f = side(from);
  const b = side(to);
  const direct = from.filter((n) => b.dist.has(n));
  if (direct.length)
    return {
      paths: [{ nodes: [direct[0]!], edges: [] }],
      hops: 0,
      visited: f.dist.size + b.dist.size,
      truncated: false,
    };

  let truncated = false;
  while (f.depth + b.depth < maxHops && f.frontier.length && b.frontier.length) {
    const s = f.frontier.length <= b.frontier.length ? f : b;
    const other = s === f ? b : f;
    const next = new Set<string>();
    const nb = await neighbors(s.frontier);
    for (const u of s.frontier) {
      for (const { node: v, edge } of nb.get(u) ?? []) {
        const d = s.dist.get(v);
        if (d === undefined) {
          s.dist.set(v, s.depth + 1);
          s.parents.set(v, [{ node: u, edge }]);
          next.add(v);
        } else if (d === s.depth + 1) {
          const list = s.parents.get(v)!;
          if (!list.some((p) => p.node === u && p.edge === edge)) list.push({ node: u, edge });
        }
      }
    }
    s.depth++;
    s.frontier = [...next];
    const meet = s.frontier.filter((n) => other.dist.has(n));
    if (meet.length) {
      const best = Math.min(...meet.map((m) => f.dist.get(m)! + b.dist.get(m)!));
      const paths: PathResult[] = [];
      for (const m of meet.filter((n) => f.dist.get(n)! + b.dist.get(n)! === best).sort()) {
        for (const head of chains(f, m, maxPaths)) {
          for (const tail of chains(b, m, maxPaths)) {
            paths.push({
              nodes: [...head.nodes, ...tail.nodes.slice(0, -1).reverse()],
              edges: [...head.edges, ...[...tail.edges].reverse()],
            });
            if (paths.length >= maxPaths) break;
          }
          if (paths.length >= maxPaths) break;
        }
        if (paths.length >= maxPaths) break;
      }
      return { paths, hops: best, visited: f.dist.size + b.dist.size, truncated: false };
    }
    if (f.dist.size + b.dist.size >= maxVisited) {
      truncated = true;
      break;
    }
  }
  return { paths: [], hops: null, visited: f.dist.size + b.dist.size, truncated };
}

/** Builds a NeighborFn over an in-memory undirected edge list (used by tests and small graphs). */
export function memoryNeighbors(edges: { id: string; a: string; b: string }[]): NeighborFn {
  const adj = new Map<string, Step[]>();
  for (const e of edges) {
    adj.set(e.a, [...(adj.get(e.a) ?? []), { node: e.b, edge: e.id }]);
    adj.set(e.b, [...(adj.get(e.b) ?? []), { node: e.a, edge: e.id }]);
  }
  return async (nodes) => new Map(nodes.map((n) => [n, adj.get(n) ?? []]));
}
