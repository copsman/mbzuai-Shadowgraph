"use client";

import type Graph from "graphology";
import { useCallback, useMemo } from "react";
import {
  analyse,
  buildGraph,
  topBrokers,
  visibleSets,
  yearRange,
  type Analysis,
  type Filters,
  type WEdge,
  type WNode,
} from "@/lib/graph/analysis";
import { groupColor, type GraphColors } from "./colors";
import type { NodeSelection } from "./DetailsPanel";
import type { Endpoint } from "./EntityPicker";
import type { GroupInfo } from "./InsightsPanel";
import type { PathHighlight } from "./usePathFinder";

/** The selected item or link, if any. */
export type Selection = { kind: "node" | "edge"; id: string } | null;
export type ColorBy = "type" | "group";
export type SizeBy = "links" | "bridge";

export interface GraphViewInput {
  graph: Graph;
  nodes: Map<string, WNode>;
  edges: Map<string, WEdge>;
  filters: Filters;
  selected: Selection;
  hover: string | null;
  pathFrom: Endpoint | null;
  pathTo: Endpoint | null;
  pathHighlight: PathHighlight | null;
  colorBy: ColorBy;
  sizeBy: SizeBy;
  colors: GraphColors;
  groupNames: Record<number, string>;
}

/** Groups of two or more visible items, named by the AI (when asked) or after their best-connected item. */
export function namedGroups(
  analysis: Analysis,
  nodes: Map<string, WNode>,
  colors: GraphColors,
  groupNames: Record<number, string>,
): GroupInfo[] {
  return analysis.communitySizes
    .filter(([, size]) => size >= 2)
    .map(([gid, size]) => {
      const members = Object.entries(analysis.communities)
        .filter(([, c]) => c === gid)
        .map(([id]) => id);
      const lead = members.sort((a, b) => (analysis.degree[b] ?? 0) - (analysis.degree[a] ?? 0))[0];
      const leadNode = lead ? nodes.get(lead) : undefined;
      return {
        id: gid,
        size,
        color: groupColor(colors, gid),
        name: groupNames[gid] ?? (leadNode ? `Around ${leadNode.label}` : `Group ${gid + 1}`),
        lead: leadNode,
      };
    });
}

/** What the Details panel shows for the selected item: its links, group, bridge score and pin state. */
export function nodeDetails(
  node: WNode,
  analysis: Analysis,
  more: Record<string, number>,
  groups: GroupInfo[],
  pinned: Set<string>,
): NodeSelection {
  const group = analysis.communities[node.id];
  return {
    node,
    links: analysis.degree[node.id] ?? 0,
    more: more[node.id] ?? 0,
    group:
      group !== undefined
        ? { id: group, name: groups.find((g) => g.id === group)?.name ?? `Group ${group + 1}` }
        : null,
    bridge: analysis.betweenness[node.id] ?? 0,
    pinned: pinned.has(node.id),
  };
}

/**
 * What the canvas shows: the items and links that pass the filters, their analysis (groups, links, bridges), the
 * counts for the filter panel, and the Sigma reducers that colour, size and fade items for the current selection,
 * hover and path.
 */
export function useGraphView(v: GraphViewInput) {
  const { graph, nodes, edges, filters, selected, hover, pathFrom, pathTo, pathHighlight } = v;
  const { colorBy, sizeBy, colors, groupNames } = v;

  const keep = useMemo(
    () =>
      new Set(
        [
          selected?.kind === "node" ? selected.id : "",
          pathFrom?.key ?? "",
          pathTo?.key ?? "",
        ].filter(Boolean),
      ),
    [selected, pathFrom, pathTo],
  );
  const visible = useMemo(
    () => visibleSets(nodes, edges, filters, keep),
    [nodes, edges, filters, keep],
  );
  const analysis = useMemo(
    () =>
      analyse(
        buildGraph(
          [...visible.nodes].map((id) => nodes.get(id)!),
          [...visible.edges].map((id) => edges.get(id)!),
        ),
      ),
    [visible, nodes, edges],
  );
  const range = useMemo(() => yearRange(nodes.values()), [nodes]);
  const ruleCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const e of edges.values()) c[e.rule] = (c[e.rule] ?? 0) + 1;
    return c;
  }, [edges]);
  const typeCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const n of nodes.values()) c[n.type] = (c[n.type] ?? 0) + 1;
    return c;
  }, [nodes]);
  const maxDegree = useMemo(() => Math.max(1, ...Object.values(analysis.degree)), [analysis]);

  const focus = hover ?? (selected?.kind === "node" ? selected.id : null);
  const focusNeighbours = useMemo(() => {
    if (!focus || !graph.hasNode(focus)) return null;
    return new Set([focus, ...graph.neighbors(focus)]);
  }, [focus, graph, edges]);

  const nodeReducer = useCallback(
    (id: string) => {
      if (!visible.nodes.has(id)) return { hidden: true };
      const n = nodes.get(id)!;
      const base =
        colorBy === "type"
          ? (colors[n.type as keyof GraphColors] ?? colors.muted)
          : groupColor(colors, analysis.communities[id]);
      const metric =
        sizeBy === "links"
          ? Math.sqrt((analysis.degree[id] ?? 0) / maxDegree)
          : (analysis.betweenness[id] ?? 0);
      const size = (n.type === "file" ? 3 : 4.5) + metric * 10;
      const inPath = pathHighlight?.nodes.has(id);
      const faded = pathHighlight ? !inPath : focusNeighbours ? !focusNeighbours.has(id) : false;
      const isSelected = selected?.kind === "node" && selected.id === id;
      return {
        color: faded ? colors.border : base,
        size: isSelected || inPath ? size + 3 : size,
        label: faded ? "" : (graph.getNodeAttribute(id, "label") as string),
        forceLabel:
          isSelected ||
          !!inPath ||
          (!!focusNeighbours && focusNeighbours.has(id) && graph.degree(focus!) < 25),
        highlighted: isSelected,
        zIndex: faded ? 0 : 1,
      };
    },
    [
      visible,
      nodes,
      colorBy,
      colors,
      analysis,
      sizeBy,
      maxDegree,
      pathHighlight,
      focusNeighbours,
      selected,
      graph,
      focus,
    ],
  );
  const edgeReducer = useCallback(
    (id: string) => {
      if (!visible.edges.has(id)) return { hidden: true };
      const e = edges.get(id)!;
      const strong = e.rule === "duplicate_of" || e.rule === "created_near";
      let color = strong ? colors.strong : e.rule === "same_person" ? colors.person : colors.muted;
      let size = strong ? 2 : 1;
      if (pathHighlight) {
        if (pathHighlight.edges.has(id)) {
          color = colors.ring;
          size = 3.5;
        } else color = colors.border;
      } else if (focusNeighbours && focus) {
        if (e.source === focus || e.target === focus) size += 1;
        else color = colors.border;
      }
      if (selected?.kind === "edge" && selected.id === id) {
        color = colors.ring;
        size = 4;
      }
      return { color, size, zIndex: size > 1 ? 1 : 0 };
    },
    [visible, edges, colors, pathHighlight, focusNeighbours, focus, selected],
  );

  const groups = namedGroups(analysis, nodes, colors, groupNames);
  const brokers = topBrokers(analysis, nodes, 5);
  const visibleList = [...visible.nodes].sort(
    (a, b) => (analysis.degree[b] ?? 0) - (analysis.degree[a] ?? 0),
  );

  return {
    visible,
    analysis,
    range,
    ruleCounts,
    typeCounts,
    nodeReducer,
    edgeReducer,
    groups,
    brokers,
    visibleList,
  };
}
