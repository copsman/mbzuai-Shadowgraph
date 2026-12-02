"use client";

import Graph from "graphology";
import forceAtlas2 from "graphology-layout-forceatlas2";
import noverlap from "graphology-layout-noverlap";
import {
  Download,
  Expand,
  Focus,
  Loader2,
  Network,
  RotateCcw,
  Shuffle,
  Trash2,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type Sigma from "sigma";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  analyse,
  buildGraph,
  defaultFilters,
  exportJson,
  topBrokers,
  visibleSets,
  yearRange,
  type Filters,
} from "@/lib/graph/analysis";
import { cn } from "@/lib/utils";
import { AddNodeSearch } from "./AddNodeSearch";
import type { Endpoint } from "./EntityPicker";
import { FALLBACK_COLORS, groupColor, resolveGraphColors, type GraphColors } from "./colors";
import { DetailsPanel, TYPE_NAME } from "./DetailsPanel";
import { FiltersPanel } from "./FiltersPanel";
import { InsightsPanel, type GroupInfo } from "./InsightsPanel";
import { PathPanel } from "./PathPanel";
import { SigmaCanvas } from "./SigmaCanvas";
import { api, useGraphData, type PathResponse } from "./useGraphData";

type Selection = { kind: "node" | "edge"; id: string } | null;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

function Toggle2<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-center rounded-md border p-0.5 text-xs"
    >
      <span className="px-1.5 text-muted-foreground">{label}</span>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "rounded px-1.5 py-0.5 text-muted-foreground",
            value === v && "bg-muted text-foreground",
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** Link-analysis workspace (US-14–US-19): expand, filter, find paths, groups and bridges, AI insights. */
export function GraphWorkspace({ seeds }: { seeds: string[] }) {
  const data = useGraphData();
  const graph = useMemo(
    () => new Graph({ type: "undirected", multi: true, allowSelfLoops: false }),
    [],
  );
  const renderer = useRef<Sigma | null>(null);
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [colorBy, setColorBy] = useState<"type" | "group">("type");
  const [sizeBy, setSizeBy] = useState<"links" | "bridge">("links");
  const [selected, setSelected] = useState<Selection>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<Set<string>>(new Set());
  const [groupNames, setGroupNames] = useState<Record<number, string>>({});
  // path ends are chosen by name or from the graph; a typed person (identity:N) need not be a node in the graph
  const [pathFrom, setPathFrom] = useState<Endpoint | null>(null);
  const [pathTo, setPathTo] = useState<Endpoint | null>(null);
  const [hops, setHops] = useState(4);
  const [pathResult, setPathResult] = useState<PathResponse | null>(null);
  const [activePath, setActivePath] = useState<number | null>(null);
  const [tab, setTab] = useState("details");
  const [colors, setColors] = useState<GraphColors>(FALLBACK_COLORS);
  const { resolvedTheme } = useTheme();
  const fitted = useRef(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setColors(resolveGraphColors()));
    return () => cancelAnimationFrame(id);
  }, [resolvedTheme]);

  // seed from the URL once
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || !seeds.length) return;
    seeded.current = true;
    void data.seed(seeds).then((r) => {
      const first = seeds[0]!.startsWith("identity:")
        ? r?.nodes.find((n) => n.type === "person")?.id
        : seeds[0];
      if (first) setSelected({ kind: "node", id: first });
    });
  }, [seeds, data]);

  // keep the graphology graph in step with the data; new items start next to a neighbour, then a short layout
  useEffect(() => {
    const adj = new Map<string, string[]>();
    for (const e of data.edges.values()) {
      adj.set(e.source, [...(adj.get(e.source) ?? []), e.target]);
      adj.set(e.target, [...(adj.get(e.target) ?? []), e.source]);
    }
    let added = 0;
    for (const n of data.nodes.values()) {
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
    for (const e of data.edges.values())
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
  }, [data.nodes, data.edges, graph, pinned]);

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
    () => visibleSets(data.nodes, data.edges, filters, keep),
    [data.nodes, data.edges, filters, keep],
  );
  const analysis = useMemo(
    () =>
      analyse(
        buildGraph(
          [...visible.nodes].map((id) => data.nodes.get(id)!),
          [...visible.edges].map((id) => data.edges.get(id)!),
        ),
      ),
    [visible, data.nodes, data.edges],
  );
  const range = useMemo(() => yearRange(data.nodes.values()), [data.nodes]);
  const ruleCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const e of data.edges.values()) c[e.rule] = (c[e.rule] ?? 0) + 1;
    return c;
  }, [data.edges]);
  const typeCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const n of data.nodes.values()) c[n.type] = (c[n.type] ?? 0) + 1;
    return c;
  }, [data.nodes]);
  const maxDegree = useMemo(() => Math.max(1, ...Object.values(analysis.degree)), [analysis]);
  const pathHighlight = useMemo(() => {
    const p = activePath !== null ? pathResult?.paths[activePath] : null;
    return p
      ? { nodes: new Set(p.nodes.map((n) => n.id)), edges: new Set(p.edges.map((e) => e.id)) }
      : null;
  }, [activePath, pathResult]);

  const focus = hover ?? (selected?.kind === "node" ? selected.id : null);
  const focusNeighbours = useMemo(() => {
    if (!focus || !graph.hasNode(focus)) return null;
    return new Set([focus, ...graph.neighbors(focus)]);
  }, [focus, graph, data.edges]);

  const nodeReducer = useCallback(
    (id: string) => {
      if (!visible.nodes.has(id)) return { hidden: true };
      const n = data.nodes.get(id)!;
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
      data.nodes,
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
      const e = data.edges.get(id)!;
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
    [visible, data.edges, colors, pathHighlight, focusNeighbours, focus, selected],
  );

  const centerOn = useCallback((id: string) => {
    const r = renderer.current;
    const d = r?.getNodeDisplayData(id);
    if (r && d)
      void r
        .getCamera()
        .animate({ x: d.x, y: d.y, ratio: Math.min(r.getCamera().ratio, 0.7) }, { duration: 400 });
  }, []);
  const select = useCallback(
    (id: string) => {
      setSelected({ kind: "node", id });
      setTab("details");
      setFilters((f) =>
        f.hidden.has(id) ? { ...f, hidden: new Set([...f.hidden].filter((x) => x !== id)) } : f,
      );
      requestAnimationFrame(() => centerOn(id));
    },
    [centerOn],
  );
  const expand = useCallback(
    async (id: string) => {
      await data.expand([id], { generic: filters.showGeneric });
      setSelected({ kind: "node", id });
    },
    [data, filters.showGeneric],
  );
  const addNode = useCallback(
    async (key: string) => {
      const r = data.nodes.size ? await data.expand([key], { cap: 30 }) : await data.seed([key]);
      const first = key.startsWith("identity:")
        ? r?.nodes.find((n) => n.type === "person")?.id
        : key;
      if (first) setTimeout(() => select(first), 50);
    },
    [data, select],
  );
  const endpointOf = (id: string): Endpoint => ({
    key: id,
    label: data.nodes.get(id)?.label ?? id,
  });
  // a new end makes the last result stale
  const setEnd = (which: "from" | "to", v: Endpoint | null) => {
    (which === "from" ? setPathFrom : setPathTo)(v);
    setPathResult(null);
    setActivePath(null);
  };
  const findPath = useCallback(async () => {
    if (!pathFrom || !pathTo) return;
    const r = await data.run(() => api.path(pathFrom.key, pathTo.key, hops, filters.showGeneric));
    setPathResult(r);
    if (r?.paths.length) {
      data.merge({
        nodes: r.paths.flatMap((p) => p.nodes),
        edges: r.paths.flatMap((p) => p.edges),
      });
      setActivePath(0);
    } else setActivePath(null);
    setTab("path");
  }, [pathFrom, pathTo, hops, filters.showGeneric, data]);

  const selNode = selected?.kind === "node" ? data.nodes.get(selected.id) : undefined;
  const selEdge = selected?.kind === "edge" ? data.edges.get(selected.id) : undefined;
  const groups: GroupInfo[] = analysis.communitySizes
    .filter(([, size]) => size >= 2)
    .map(([gid, size]) => {
      const members = Object.entries(analysis.communities)
        .filter(([, c]) => c === gid)
        .map(([id]) => id);
      const lead = members.sort((a, b) => (analysis.degree[b] ?? 0) - (analysis.degree[a] ?? 0))[0];
      const leadNode = lead ? data.nodes.get(lead) : undefined;
      return {
        id: gid,
        size,
        color: groupColor(colors, gid),
        name: groupNames[gid] ?? (leadNode ? `Around ${leadNode.label}` : `Group ${gid + 1}`),
        lead: leadNode,
      };
    });
  const brokers = topBrokers(analysis, data.nodes, 5);
  const visibleList = [...visible.nodes].sort(
    (a, b) => (analysis.degree[b] ?? 0) - (analysis.degree[a] ?? 0),
  );

  const exportPng = async () => {
    if (!renderer.current) return;
    const { downloadAsPNG } = await import("@sigma/export-image");
    await downloadAsPNG(renderer.current, {
      fileName: "shadowgraph-link-analysis",
      backgroundColor: colors.bg,
    });
  };
  const exportFile = () => {
    const blob = new Blob([exportJson(data.nodes, data.edges, visible, analysis)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "shadowgraph-link-analysis.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const empty = data.nodes.size === 0;

  return (
    <div className="grid gap-4 xl:grid-cols-[230px_minmax(0,1fr)_340px]">
      <details className="group rounded-xl border bg-card p-4 xl:block" open>
        <summary className="cursor-pointer text-sm font-semibold xl:pointer-events-none xl:list-none">
          Filters
        </summary>
        <div className="mt-3">
          <FiltersPanel
            filters={filters}
            onChange={setFilters}
            ruleCounts={ruleCounts}
            typeCounts={typeCounts}
            range={range}
          />
        </div>
      </details>

      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Graph tools">
          <AddNodeSearch onAdd={addNode} label={empty ? "Start with a file or person" : "Add"} />
          <Button
            size="sm"
            variant="outline"
            disabled={!selNode || data.busy}
            onClick={() => selNode && void expand(selNode.id)}
          >
            <Expand className="size-4" aria-hidden /> Expand
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => renderer.current?.getCamera().animatedReset({ duration: 300 })}
            aria-label="Fit to view"
          >
            <Focus className="size-4" aria-hidden />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Re-run layout"
            onClick={() => {
              forceAtlas2.assign(graph, {
                iterations: 120,
                settings: forceAtlas2.inferSettings(graph),
              });
              noverlap.assign(graph, { maxIterations: 40 });
            }}
          >
            <Shuffle className="size-4" aria-hidden />
          </Button>
          <Toggle2
            label="Colour"
            value={colorBy}
            options={[
              ["type", "Type"],
              ["group", "Group"],
            ]}
            onChange={setColorBy}
          />
          <Toggle2
            label="Size"
            value={sizeBy}
            options={[
              ["links", "Links"],
              ["bridge", "Bridges"],
            ]}
            onChange={setSizeBy}
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="ghost" disabled={empty} aria-label="Export">
                <Download className="size-4" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onSelect={() => void exportPng()}>Image (PNG)</DropdownMenuItem>
              <DropdownMenuItem onSelect={exportFile}>Data (JSON)</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            size="sm"
            variant="ghost"
            disabled={empty}
            aria-label="Clear the workspace"
            onClick={() => {
              data.clear();
              graph.clear();
              setSelected(null);
              setPathResult(null);
              setActivePath(null);
              setPathFrom(null);
              setPathTo(null);
              fitted.current = false;
            }}
          >
            <Trash2 className="size-4" aria-hidden />
          </Button>
          <span
            className="ml-auto text-xs text-muted-foreground tabular-nums"
            aria-live="polite"
            data-testid="graph-stats"
          >
            {data.busy ? (
              <Loader2 className="mr-1 inline size-3.5 animate-spin" aria-hidden />
            ) : null}
            {visible.nodes.size} items · {visible.edges.size} links shown
          </span>
        </div>
        {data.error ? (
          <p
            role="alert"
            className="rounded-md bg-warning px-3 py-1.5 text-sm text-warning-foreground"
          >
            {data.error}
          </p>
        ) : null}
        <div className="relative h-[min(72dvh,720px)] min-h-[440px] overflow-hidden rounded-xl border bg-card">
          <SigmaCanvas
            graph={graph}
            nodeReducer={nodeReducer}
            edgeReducer={edgeReducer}
            refreshKey={[nodeReducer, edgeReducer]}
            colors={{ label: colors.fg, hoverBg: colors.card, hoverBorder: colors.border }}
            onReady={(r) => (renderer.current = r)}
            onNodeClick={(id) => setSelected({ kind: "node", id })}
            onNodeDoubleClick={(id) => void expand(id)}
            onEdgeClick={(id) => {
              setSelected({ kind: "edge", id });
              setTab("details");
            }}
            onStageClick={() => {
              setSelected(null);
              setActivePath(null);
            }}
            onHover={setHover}
            label={`Link graph with ${visible.nodes.size} items and ${visible.edges.size} links. Use the List tab for a keyboard-accessible view.`}
          />
          {empty && !data.busy ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <Network className="size-10 text-muted-foreground" aria-hidden />
              <p className="font-medium">Start from a file or a person</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Add something you are investigating, then expand items to see who and what they
                connect to. Every link shows the metadata behind it.
              </p>
              <AddNodeSearch onAdd={addNode} label="Find a file or person" />
              <Button size="sm" variant="link" onClick={() => setTab("path")}>
                Or find how two items are connected
              </Button>
            </div>
          ) : null}
          <ul
            className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap gap-2 rounded-md bg-card/90 px-2 py-1 text-xs"
            aria-label="Legend"
          >
            {colorBy === "type"
              ? (["file", "person", "software", "device"] as const).map((t) => (
                  <li key={t} className="flex items-center gap-1">
                    <span
                      className="size-2.5 rounded-full"
                      style={{ background: colors[t] }}
                      aria-hidden
                    />
                    {TYPE_NAME[t]}
                  </li>
                ))
              : groups.slice(0, 6).map((g) => (
                  <li key={g.id} className="flex max-w-[12rem] items-center gap-1">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ background: g.color }}
                      aria-hidden
                    />
                    <span className="truncate">{g.name}</span>
                  </li>
                ))}
            <li className="flex items-center gap-1">
              <span className="h-0.5 w-4" style={{ background: colors.strong }} aria-hidden />{" "}
              duplicate / same session
            </li>
          </ul>
        </div>
        <p className="text-xs text-muted-foreground">
          Click to select · double-click to expand · scroll to zoom · drag to pan. Links are leads
          to verify, not conclusions.
        </p>
      </div>

      <div className="rounded-xl border bg-card p-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="mb-3 grid w-full grid-cols-4">
            <TabsTrigger value="details">Details</TabsTrigger>
            <TabsTrigger value="path">Path</TabsTrigger>
            <TabsTrigger value="insights">AI</TabsTrigger>
            <TabsTrigger value="list">List</TabsTrigger>
          </TabsList>
          <TabsContent value="details">
            <DetailsPanel
              node={
                selNode
                  ? {
                      node: selNode,
                      links: analysis.degree[selNode.id] ?? 0,
                      more: data.more[selNode.id] ?? 0,
                      group:
                        analysis.communities[selNode.id] !== undefined
                          ? {
                              id: analysis.communities[selNode.id]!,
                              name:
                                groups.find((g) => g.id === analysis.communities[selNode.id])
                                  ?.name ?? `Group ${analysis.communities[selNode.id]! + 1}`,
                            }
                          : null,
                      bridge: analysis.betweenness[selNode.id] ?? 0,
                      pinned: pinned.has(selNode.id),
                    }
                  : null
              }
              edge={selEdge ?? null}
              edgeEnds={
                selEdge
                  ? [data.nodes.get(selEdge.source), data.nodes.get(selEdge.target)]
                  : undefined
              }
              onExpand={(id) => void expand(id)}
              onHide={(id) => {
                setFilters((f) => ({ ...f, hidden: new Set([...f.hidden, id]) }));
                setSelected(null);
              }}
              onPin={(id) =>
                setPinned((p) => {
                  const n = new Set(p);
                  if (n.has(id)) n.delete(id);
                  else n.add(id);
                  return n;
                })
              }
              onPathFrom={(id) => {
                setEnd("from", endpointOf(id));
                setTab("path");
              }}
              onPathTo={(id) => {
                setEnd("to", endpointOf(id));
                setTab("path");
              }}
            />
          </TabsContent>
          <TabsContent value="path">
            <PathPanel
              from={pathFrom}
              to={pathTo}
              onFrom={(v) => setEnd("from", v)}
              onTo={(v) => setEnd("to", v)}
              hops={hops}
              onHops={setHops}
              onClear={() => {
                setPathFrom(null);
                setPathTo(null);
                setPathResult(null);
                setActivePath(null);
              }}
              onFind={() => void findPath()}
              busy={data.busy}
              result={pathResult}
              active={activePath}
              onShow={(i) => setActivePath(i === activePath ? null : i)}
              onSelect={select}
            />
          </TabsContent>
          <TabsContent value="insights">
            <InsightsPanel
              visibleKeys={[...visible.nodes]}
              visibleEdges={[...visible.edges]}
              communities={analysis.communities}
              groups={groups}
              brokers={brokers}
              onSelect={select}
              onGroupNames={setGroupNames}
              onLoadFiles={async (keys) => {
                await data.expand(keys, { cap: 8 });
              }}
            />
          </TabsContent>
          <TabsContent value="list">
            <ul
              className="max-h-[60dvh] space-y-0.5 overflow-auto text-sm"
              aria-label="Items in view"
            >
              {visibleList.length === 0 ? (
                <li className="text-muted-foreground">Nothing in view.</li>
              ) : null}
              {visibleList.slice(0, 300).map((id) => {
                const n = data.nodes.get(id)!;
                return (
                  <li key={id} className="flex items-center gap-2">
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ background: colors[n.type as keyof GraphColors] }}
                      aria-hidden
                    />
                    <button
                      type="button"
                      className="flex-1 truncate text-left hover:underline"
                      onClick={() => select(id)}
                    >
                      {n.label}
                    </button>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {analysis.degree[id] ?? 0}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-1.5"
                      aria-label={`Expand ${n.label}`}
                      onClick={() => void expand(id)}
                    >
                      <Expand className="size-3.5" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          </TabsContent>
        </Tabs>
        {selected || pathResult ? (
          <Button
            size="sm"
            variant="ghost"
            className="mt-3"
            onClick={() => {
              setSelected(null);
              setActivePath(null);
            }}
          >
            <RotateCcw className="size-4" aria-hidden /> Clear selection
          </Button>
        ) : null}
      </div>
    </div>
  );
}
