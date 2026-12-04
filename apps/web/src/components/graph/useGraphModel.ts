"use client";

import Graph from "graphology";
import forceAtlas2 from "graphology-layout-forceatlas2";
import noverlap from "graphology-layout-noverlap";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type Sigma from "sigma";
import type { WEdge, WNode } from "@/lib/graph/analysis";

/** A stable number in [0, 1) for a string (FNV-1a), so an item always starts at the same spot. */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

/**
 * The graphology graph drawn by the canvas, kept in step with the workspace data: new items start next to a
 * neighbour, then a short force layout runs (pinned items stay where they are). Also holds the Sigma renderer
 * and the camera and layout actions of the toolbar.
 */
export function useGraphModel(
  nodes: Map<string, WNode>,
  edges: Map<string, WEdge>,
  pinned: Set<string>,
) {
  const graph = useMemo(
    () => new Graph({ type: "undirected", multi: true, allowSelfLoops: false }),
    [],
  );
  const renderer = useRef<Sigma | null>(null);
  const fitted = useRef(false);

  // keep the graphology graph in step with the data; new items start next to a neighbour, then a short layout
  useEffect(() => {
    const adj = new Map<string, string[]>();
    for (const e of edges.values()) {
      adj.set(e.source, [...(adj.get(e.source) ?? []), e.target]);
      adj.set(e.target, [...(adj.get(e.target) ?? []), e.source]);
    }
    let added = 0;
    for (const n of nodes.values()) {
      const attrs = {
        label: n.label.length > 42 ? `${n.label.slice(0, 40)}…` : n.label,
        ntype: n.type,
        generic: n.generic,
      };
      if (graph.hasNode(n.id)) {
        graph.mergeNodeAttributes(n.id, attrs);
        continue;
      }
      const anchor = (adj.get(n.id) ?? []).find((m) => graph.hasNode(m));
      const a = anchor ? graph.getNodeAttributes(anchor) : { x: 0, y: 0 };
      const angle = hash(n.id) * Math.PI * 2;
      const r = anchor ? 2 + hash(`${n.id}r`) * 3 : 10 * Math.sqrt(hash(`${n.id}r`));
      graph.addNode(n.id, {
        ...attrs,
        x: (a.x as number) + Math.cos(angle) * r,
        y: (a.y as number) + Math.sin(angle) * r,
        size: 4,
        color: "#888888",
      });
      added++;
    }
    for (const e of edges.values())
      if (
        !graph.hasEdge(e.id) &&
        graph.hasNode(e.source) &&
        graph.hasNode(e.target) &&
        e.source !== e.target
      )
        graph.addEdgeWithKey(e.id, e.source, e.target, {
          rule: e.rule,
          generic: e.generic,
          size: 1,
        });
    if (added && graph.order > 1) {
      graph.forEachNode((id) => graph.setNodeAttribute(id, "fixed", pinned.has(id)));
      forceAtlas2.assign(graph, {
        iterations: added > 40 ? 160 : 90,
        settings: {
          ...forceAtlas2.inferSettings(graph),
          gravity: 1,
          scalingRatio: 6,
          barnesHutOptimize: graph.order > 300,
        },
      });
      noverlap.assign(graph, { maxIterations: 40, settings: { ratio: 1.3, margin: 2 } });
      if (!fitted.current && renderer.current) {
        fitted.current = true;
        requestAnimationFrame(() => renderer.current?.getCamera().animatedReset({ duration: 300 }));
      }
    }
  }, [nodes, edges, graph, pinned]);

  /** Shows the whole graph. */
  const fit = useCallback(() => {
    void renderer.current?.getCamera().animatedReset({ duration: 300 });
  }, []);
  /** Runs the force layout again over every item. */
  const relayout = useCallback(() => {
    forceAtlas2.assign(graph, {
      iterations: 120,
      settings: forceAtlas2.inferSettings(graph),
    });
    noverlap.assign(graph, { maxIterations: 40 });
  }, [graph]);
  /** Moves the camera to an item (zooming in if needed). */
  const centerOn = useCallback((id: string) => {
    const r = renderer.current;
    const d = r?.getNodeDisplayData(id);
    if (r && d)
      void r
        .getCamera()
        .animate({ x: d.x, y: d.y, ratio: Math.min(r.getCamera().ratio, 0.7) }, { duration: 400 });
  }, []);
  /** Empties the graph; the next items loaded are fitted to the view again. */
  const reset = useCallback(() => {
    graph.clear();
    fitted.current = false;
  }, [graph]);

  return { graph, renderer, fit, relayout, centerOn, reset };
}
