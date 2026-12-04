"use client";

import { useCallback, useRef, useState } from "react";
import type { WEdge, WNode } from "@/lib/graph/analysis";

export interface ExpandResult {
  nodes: WNode[];
  edges: WEdge[];
  more: Record<string, number>;
}
export interface PathResponse {
  hops: number | null;
  truncated: boolean;
  visited: number;
  paths: { nodes: WNode[]; edges: WEdge[] }[];
}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const body = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `Request failed (${r.status})`);
  return body;
}

export const api = {
  expand: (keys: string[], opts: { generic?: boolean; cap?: number } = {}) =>
    getJson<ExpandResult>(
      `/api/graph/expand?nodes=${encodeURIComponent(keys.join(","))}&generic=${opts.generic ? 1 : 0}&cap=${opts.cap ?? 25}`,
    ),
  path: (from: string, to: string, hops = 4, generic = false) =>
    getJson<PathResponse>(
      `/api/graph/path?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&hops=${hops}&generic=${generic ? 1 : 0}`,
    ),
  post: <T>(url: string, body: unknown) =>
    getJson<T>(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
};

/** Workspace data: nodes and links accumulate as the analyst expands; every load is merged, never replaced. */
export function useGraphData() {
  const [nodes, setNodes] = useState<Map<string, WNode>>(new Map());
  const [edges, setEdges] = useState<Map<string, WEdge>>(new Map());
  const [more, setMore] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const version = useRef(0);

  const merge = useCallback(
    (
      r: { nodes: WNode[]; edges: WEdge[]; more?: Record<string, number> },
      expanded: string[] = [],
    ) => {
      setNodes((prev) => {
        const next = new Map(prev);
        for (const n of r.nodes) next.set(n.id, { ...prev.get(n.id), ...n });
        return next;
      });
      setEdges((prev) => {
        const next = new Map(prev);
        for (const e of r.edges) next.set(e.id, { ...prev.get(e.id), ...e });
        return next;
      });
      setMore((prev) => {
        const next = { ...prev };
        for (const k of expanded) delete next[k];
        return { ...next, ...(r.more ?? {}) };
      });
      version.current++;
    },
    [],
  );

  const run = useCallback(async <T>(fn: () => Promise<T>): Promise<T | null> => {
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  const expand = useCallback(
    (keys: string[], opts: { generic?: boolean; cap?: number } = {}) =>
      run(async () => {
        const r = await api.expand(keys, opts);
        merge(r, keys);
        return r;
      }),
    [merge, run],
  );

  /** Seed: the node itself, then its people/software/devices one more hop (a two-hop start like the entity pages). */
  const seed = useCallback(
    (keys: string[]) =>
      run(async () => {
        const first = await api.expand(keys, { cap: 30 });
        merge(first, keys);
        const hubs = first.nodes
          .filter((n) => n.type !== "file" && !keys.includes(n.id) && !n.generic)
          .slice(0, 8)
          .map((n) => n.id);
        if (hubs.length) merge(await api.expand(hubs, { cap: 10 }), []);
        return first;
      }),
    [merge, run],
  );

  const clear = useCallback(() => {
    setNodes(new Map());
    setEdges(new Map());
    setMore({});
    version.current++;
  }, []);

  return { nodes, edges, more, busy, error, setError, merge, expand, seed, clear, run };
}

/** The workspace data and its actions, as useGraphData returns them. */
export type GraphData = ReturnType<typeof useGraphData>;
