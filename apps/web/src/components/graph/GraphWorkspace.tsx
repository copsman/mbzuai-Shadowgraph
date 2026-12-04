"use client";

import { RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { defaultFilters, exportJson, type Filters } from "@/lib/graph/analysis";
import { DetailsPanel } from "./DetailsPanel";
import type { Endpoint } from "./EntityPicker";
import { downloadJson, downloadPng } from "./exportGraph";
import { FiltersPanel } from "./FiltersPanel";
import { GraphEmptyState, GraphLegend } from "./GraphOverlays";
import { GraphToolbar } from "./GraphToolbar";
import { InsightsPanel } from "./InsightsPanel";
import { ItemList } from "./ItemList";
import { PathPanel } from "./PathPanel";
import { SigmaCanvas } from "./SigmaCanvas";
import { useGraphColors } from "./useGraphColors";
import { useGraphData } from "./useGraphData";
import { useGraphModel } from "./useGraphModel";
import {
  nodeDetails,
  useGraphView,
  type ColorBy,
  type Selection,
  type SizeBy,
} from "./useGraphView";
import { usePathFinder } from "./usePathFinder";

/** Link-analysis workspace (US-14–US-19): expand, filter, find paths, groups and bridges, AI insights. */
export function GraphWorkspace({ seeds }: { seeds: string[] }) {
  const data = useGraphData();
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [colorBy, setColorBy] = useState<ColorBy>("type");
  const [sizeBy, setSizeBy] = useState<SizeBy>("links");
  const [selected, setSelected] = useState<Selection>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<Set<string>>(new Set());
  const [groupNames, setGroupNames] = useState<Record<number, string>>({});
  const [tab, setTab] = useState("details");
  const showPathTab = useCallback(() => setTab("path"), []);
  const path = usePathFinder(data, filters.showGeneric, showPathTab);
  const colors = useGraphColors();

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

  const model = useGraphModel(data.nodes, data.edges, pinned);
  const { visible, analysis, groups, ...view } = useGraphView({
    graph: model.graph,
    nodes: data.nodes,
    edges: data.edges,
    filters,
    selected,
    hover,
    pathFrom: path.from,
    pathTo: path.to,
    pathHighlight: path.highlight,
    colorBy,
    sizeBy,
    colors,
    groupNames,
  });

  const { centerOn } = model;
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

  const selNode = selected?.kind === "node" ? data.nodes.get(selected.id) : undefined;
  const selEdge = selected?.kind === "edge" ? data.edges.get(selected.id) : undefined;

  const exportPng = async () => {
    if (!model.renderer.current) return;
    await downloadPng(model.renderer.current, colors.bg);
  };
  const exportFile = () => downloadJson(exportJson(data.nodes, data.edges, visible, analysis));
  const clearWorkspace = () => {
    data.clear();
    model.reset();
    setSelected(null);
    path.clear();
  };
  const clearSelection = () => {
    setSelected(null);
    path.setActive(null);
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
            ruleCounts={view.ruleCounts}
            typeCounts={view.typeCounts}
            range={view.range}
          />
        </div>
      </details>

      <div className="flex min-w-0 flex-col gap-2">
        <GraphToolbar
          empty={empty}
          busy={data.busy}
          canExpand={!!selNode}
          onAdd={addNode}
          onExpand={() => selNode && void expand(selNode.id)}
          onFit={model.fit}
          onRelayout={model.relayout}
          colorBy={colorBy}
          onColorBy={setColorBy}
          sizeBy={sizeBy}
          onSizeBy={setSizeBy}
          onExportPng={() => void exportPng()}
          onExportJson={exportFile}
          onClear={clearWorkspace}
          shown={{ items: visible.nodes.size, links: visible.edges.size }}
        />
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
            graph={model.graph}
            nodeReducer={view.nodeReducer}
            edgeReducer={view.edgeReducer}
            refreshKey={[view.nodeReducer, view.edgeReducer]}
            colors={{ label: colors.fg, hoverBg: colors.card, hoverBorder: colors.border }}
            onReady={(r) => (model.renderer.current = r)}
            onNodeClick={(id) => setSelected({ kind: "node", id })}
            onNodeDoubleClick={(id) => void expand(id)}
            onEdgeClick={(id) => {
              setSelected({ kind: "edge", id });
              setTab("details");
            }}
            onStageClick={clearSelection}
            onHover={setHover}
            label={`Link graph with ${visible.nodes.size} items and ${visible.edges.size} links. Use the List tab for a keyboard-accessible view.`}
          />
          {empty && !data.busy ? (
            <GraphEmptyState onAdd={addNode} onFindPath={showPathTab} />
          ) : null}
          <GraphLegend colorBy={colorBy} colors={colors} groups={groups} />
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
              node={selNode ? nodeDetails(selNode, analysis, data.more, groups, pinned) : null}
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
                path.setEnd("from", endpointOf(id));
                setTab("path");
              }}
              onPathTo={(id) => {
                path.setEnd("to", endpointOf(id));
                setTab("path");
              }}
            />
          </TabsContent>
          <TabsContent value="path">
            <PathPanel
              from={path.from}
              to={path.to}
              onFrom={(v) => path.setEnd("from", v)}
              onTo={(v) => path.setEnd("to", v)}
              hops={path.hops}
              onHops={path.setHops}
              onClear={path.clear}
              onFind={() => void path.find()}
              busy={data.busy}
              result={path.result}
              active={path.active}
              onShow={(i) => path.setActive(i === path.active ? null : i)}
              onSelect={select}
            />
          </TabsContent>
          <TabsContent value="insights">
            <InsightsPanel
              visibleKeys={[...visible.nodes]}
              visibleEdges={[...visible.edges]}
              communities={analysis.communities}
              groups={groups}
              brokers={view.brokers}
              onSelect={select}
              onGroupNames={setGroupNames}
              onLoadFiles={async (keys) => {
                await data.expand(keys, { cap: 8 });
              }}
            />
          </TabsContent>
          <TabsContent value="list">
            <ItemList
              ids={view.visibleList}
              nodes={data.nodes}
              degree={analysis.degree}
              colors={colors}
              onSelect={select}
              onExpand={(id) => void expand(id)}
            />
          </TabsContent>
        </Tabs>
        {selected || path.result ? (
          <Button size="sm" variant="ghost" className="mt-3" onClick={clearSelection}>
            <RotateCcw className="size-4" aria-hidden /> Clear selection
          </Button>
        ) : null}
      </div>
    </div>
  );
}
