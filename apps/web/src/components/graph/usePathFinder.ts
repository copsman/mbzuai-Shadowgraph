"use client";

import { useCallback, useMemo, useState } from "react";
import type { Endpoint } from "./EntityPicker";
import { api, type GraphData, type PathResponse } from "./useGraphData";

/** The items and links of the path shown on the graph. */
export interface PathHighlight {
  nodes: Set<string>;
  edges: Set<string>;
}

/**
 * Path finding (US-16): the two ends, the hop limit, the last result and the path shown on the graph. Found paths
 * are merged into the workspace; `onFound` runs after every search (the workspace opens the Path tab).
 */
export function usePathFinder(data: GraphData, showGeneric: boolean, onFound: () => void) {
  // path ends are chosen by name or from the graph; a typed person (identity:N) need not be a node in the graph
  const [from, setFrom] = useState<Endpoint | null>(null);
  const [to, setTo] = useState<Endpoint | null>(null);
  const [hops, setHops] = useState(4);
  const [result, setResult] = useState<PathResponse | null>(null);
  const [active, setActive] = useState<number | null>(null);

  // a new end makes the last result stale
  const setEnd = (which: "from" | "to", v: Endpoint | null) => {
    (which === "from" ? setFrom : setTo)(v);
    setResult(null);
    setActive(null);
  };
  const clear = () => {
    setFrom(null);
    setTo(null);
    setResult(null);
    setActive(null);
  };
  const find = useCallback(async () => {
    if (!from || !to) return;
    const r = await data.run(() => api.path(from.key, to.key, hops, showGeneric));
    setResult(r);
    if (r?.paths.length) {
      data.merge({
        nodes: r.paths.flatMap((p) => p.nodes),
        edges: r.paths.flatMap((p) => p.edges),
      });
      setActive(0);
    } else setActive(null);
    onFound();
  }, [from, to, hops, showGeneric, data, onFound]);

  const highlight = useMemo((): PathHighlight | null => {
    const p = active !== null ? result?.paths[active] : null;
    return p
      ? { nodes: new Set(p.nodes.map((n) => n.id)), edges: new Set(p.edges.map((e) => e.id)) }
      : null;
  }, [active, result]);

  return { from, to, hops, setHops, result, active, setActive, setEnd, clear, find, highlight };
}
