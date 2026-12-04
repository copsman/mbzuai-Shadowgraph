import { act, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { SigmaCanvasProps } from "@/components/graph/SigmaCanvas";

// The WebGL canvas cannot run in jsdom: a stub keeps the props the workspace passes, so tests can click items
// and read the reducers.
const canvas = vi.hoisted(() => ({ props: null as SigmaCanvasProps | null }));
vi.mock("@/components/graph/SigmaCanvas", () => ({
  SigmaCanvas: (p: SigmaCanvasProps) => {
    canvas.props = p;
    return <div role="img" aria-label={p.label} />;
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { FALLBACK_COLORS } from "@/components/graph/colors";
import { TYPE_NAME } from "@/components/graph/DetailsPanel";
import { downloadJson, EXPORT_NAME } from "@/components/graph/exportGraph";
import { GraphEmptyState, GraphLegend } from "@/components/graph/GraphOverlays";
import { GraphToolbar, type GraphToolbarProps } from "@/components/graph/GraphToolbar";
import { GraphWorkspace } from "@/components/graph/GraphWorkspace";
import { ItemList, LIST_LIMIT } from "@/components/graph/ItemList";
import type { GraphData, PathResponse } from "@/components/graph/useGraphData";
import { hash, useGraphModel } from "@/components/graph/useGraphModel";
import { namedGroups, nodeDetails } from "@/components/graph/useGraphView";
import { usePathFinder } from "@/components/graph/usePathFinder";
import type { Analysis, WEdge, WNode } from "@/lib/graph/analysis";

const node = (id: string, label: string, extra: Partial<WNode> = {}): WNode => ({
  id,
  type: id.split(":")[0]!,
  label,
  generic: false,
  ref: Number(id.split(":")[1]),
  ...extra,
});
const edge = (id: string, source: string, target: string, rule: string): WEdge => ({
  id,
  source,
  target,
  rule,
  generic: false,
  edge_id: Number(id.slice(1)),
});
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const water = node("file:1", "Water report", { created_at: "2004-01-01T00:00:00Z" });
const smith = node("person:2", "Smith, John");
const acrobat = node("software:3", "acrobat");
const links = [
  edge("e1", "file:1", "person:2", "authored_by"),
  edge("e2", "file:1", "software:3", "created_with"),
];

describe("GraphToolbar", () => {
  function toolbar(over: Partial<GraphToolbarProps> = {}) {
    const p: GraphToolbarProps = {
      empty: false,
      busy: false,
      canExpand: true,
      onAdd: vi.fn(),
      onExpand: vi.fn(),
      onFit: vi.fn(),
      onRelayout: vi.fn(),
      colorBy: "type",
      onColorBy: vi.fn(),
      sizeBy: "links",
      onSizeBy: vi.fn(),
      onExportPng: vi.fn(),
      onExportJson: vi.fn(),
      onClear: vi.fn(),
      shown: { items: 3, links: 2 },
      ...over,
    };
    render(<GraphToolbar {...p} />);
    return p;
  }

  it("wires every tool and says what is in view", async () => {
    const user = userEvent.setup();
    const p = toolbar();
    const bar = screen.getByRole("toolbar", { name: "Graph tools" });
    expect(within(bar).getByRole("button", { name: "Add" })).toBeEnabled();
    await user.click(within(bar).getByRole("button", { name: "Expand" }));
    await user.click(within(bar).getByRole("button", { name: "Fit to view" }));
    await user.click(within(bar).getByRole("button", { name: "Re-run layout" }));
    await user.click(within(bar).getByRole("button", { name: "Clear the workspace" }));
    for (const fn of [p.onExpand, p.onFit, p.onRelayout, p.onClear])
      expect(fn).toHaveBeenCalledOnce();
    expect(screen.getByTestId("graph-stats")).toHaveTextContent("3 items · 2 links shown");
  });

  it("switches colour and size with pressed buttons", async () => {
    const user = userEvent.setup();
    const p = toolbar();
    const colour = screen.getByRole("group", { name: "Colour" });
    expect(within(colour).getByRole("button", { name: "Type" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(colour).getByRole("button", { name: "Group" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await user.click(within(colour).getByRole("button", { name: "Group" }));
    expect(p.onColorBy).toHaveBeenCalledWith("group");
    const size = screen.getByRole("group", { name: "Size" });
    await user.click(within(size).getByRole("button", { name: "Bridges" }));
    expect(p.onSizeBy).toHaveBeenCalledWith("bridge");
  });

  it("exports an image or the data from its menu", async () => {
    const user = userEvent.setup();
    const p = toolbar();
    await user.click(screen.getByRole("button", { name: "Export" }));
    await user.click(await screen.findByRole("menuitem", { name: "Image (PNG)" }));
    expect(p.onExportPng).toHaveBeenCalledOnce();
    await user.click(screen.getByRole("button", { name: "Export" }));
    await user.click(await screen.findByRole("menuitem", { name: "Data (JSON)" }));
    expect(p.onExportJson).toHaveBeenCalledOnce();
  });

  it("disables the tools that need items, a selection or an idle workspace", () => {
    toolbar({ empty: true, canExpand: false, shown: { items: 0, links: 0 } });
    expect(screen.getByRole("button", { name: "Start with a file or person" })).toBeEnabled();
    for (const name of ["Expand", "Export", "Clear the workspace"])
      expect(screen.getByRole("button", { name })).toBeDisabled();
    expect(screen.getByTestId("graph-stats")).toHaveTextContent("0 items · 0 links shown");
  });

  it("disables Expand while loading", () => {
    toolbar({ busy: true });
    expect(screen.getByRole("button", { name: "Expand" })).toBeDisabled();
  });
});

describe("canvas overlays", () => {
  it("the empty state offers a search and the path finder", async () => {
    const user = userEvent.setup();
    const onFindPath = vi.fn();
    render(<GraphEmptyState onAdd={vi.fn()} onFindPath={onFindPath} />);
    expect(screen.getByText("Start from a file or a person")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Find a file or person" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Or find how two items are connected" }));
    expect(onFindPath).toHaveBeenCalledOnce();
  });

  it("the legend names the item types, or the six largest groups", () => {
    const groups = Array.from({ length: 8 }, (_, i) => ({
      id: i,
      size: 2,
      color: "#000000",
      name: `Around item ${i}`,
    }));
    const items = () =>
      within(screen.getByRole("list", { name: "Legend" }))
        .getAllByRole("listitem")
        .map((li) => li.textContent?.trim());
    const { rerender } = render(
      <GraphLegend colorBy="type" colors={FALLBACK_COLORS} groups={groups} />,
    );
    expect(items()).toEqual([
      TYPE_NAME.file,
      TYPE_NAME.person,
      TYPE_NAME.software,
      TYPE_NAME.device,
      "duplicate / same session",
    ]);
    rerender(<GraphLegend colorBy="group" colors={FALLBACK_COLORS} groups={groups} />);
    expect(items()).toEqual([...groups.slice(0, 6).map((g) => g.name), "duplicate / same session"]);
  });
});

describe("ItemList (the canvas's accessible alternative)", () => {
  const nodes = new Map([water, smith].map((n) => [n.id, n]));

  it("lists items with their number of links and wires select and expand", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onExpand = vi.fn();
    render(
      <ItemList
        ids={["person:2", "file:1"]}
        nodes={nodes}
        degree={{ "person:2": 3 }}
        colors={FALLBACK_COLORS}
        onSelect={onSelect}
        onExpand={onExpand}
      />,
    );
    const list = screen.getByRole("list", { name: "Items in view" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Smith, John3", "Water report0"]);
    await user.click(within(list).getByRole("button", { name: "Smith, John" }));
    expect(onSelect).toHaveBeenCalledWith("person:2");
    await user.click(within(list).getByRole("button", { name: "Expand Water report" }));
    expect(onExpand).toHaveBeenCalledWith("file:1");
  });

  it("says when nothing is in view and lists at most LIST_LIMIT items", () => {
    const { rerender } = render(
      <ItemList
        ids={[]}
        nodes={nodes}
        degree={{}}
        colors={FALLBACK_COLORS}
        onSelect={vi.fn()}
        onExpand={vi.fn()}
      />,
    );
    expect(screen.getByText("Nothing in view.")).toBeInTheDocument();
    const many = Array.from({ length: LIST_LIMIT + 5 }, (_, i) => node(`file:${i + 10}`, `f${i}`));
    rerender(
      <ItemList
        ids={many.map((n) => n.id)}
        nodes={new Map(many.map((n) => [n.id, n]))}
        degree={{}}
        colors={FALLBACK_COLORS}
        onSelect={vi.fn()}
        onExpand={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(LIST_LIMIT);
    expect(screen.queryByText("Nothing in view.")).toBeNull();
  });
});

describe("workspace helpers", () => {
  const analysis: Analysis = {
    communities: { "file:1": 0, "person:2": 0, "software:3": 1, "file:4": 1, "file:5": 2 },
    communitySizes: [
      [0, 2],
      [1, 2],
      [2, 1],
    ],
    degree: { "file:1": 2, "person:2": 1, "software:3": 1, "file:4": 3 },
    betweenness: { "file:1": 0.4 },
  };
  const nodes = new Map(
    [water, smith, acrobat, node("file:4", "Budget")].map((n) => [n.id, n] as const),
  );

  it("hash is stable and in [0, 1)", () => {
    for (const s of ["file:1", "person:2", "file:1r", ""]) {
      expect(hash(s)).toBe(hash(s));
      expect(hash(s)).toBeGreaterThanOrEqual(0);
      expect(hash(s)).toBeLessThan(1);
    }
    expect(hash("file:1")).not.toBe(hash("file:2"));
  });

  it("names groups of two or more after their best-connected item unless the AI named them", () => {
    const groups = namedGroups(analysis, nodes, FALLBACK_COLORS, { 1: "Budget office" });
    expect(groups.map((g) => [g.id, g.size, g.name, g.lead?.id])).toEqual([
      [0, 2, "Around Water report", "file:1"],
      [1, 2, "Budget office", "file:4"],
    ]);
  });

  it("describes the selected item for the Details panel", () => {
    const groups = namedGroups(analysis, nodes, FALLBACK_COLORS, {});
    expect(nodeDetails(water, analysis, { "file:1": 7 }, groups, new Set(["file:1"]))).toEqual({
      node: water,
      links: 2,
      more: 7,
      group: { id: 0, name: "Around Water report" },
      bridge: 0.4,
      pinned: true,
    });
    // a group too small to list is still named; an item outside every group has none
    expect(nodeDetails(node("file:5", "Memo"), analysis, {}, groups, new Set()).group).toEqual({
      id: 2,
      name: "Group 3",
    });
    expect(nodeDetails(node("file:9", "New"), analysis, {}, groups, new Set())).toMatchObject({
      links: 0,
      more: 0,
      group: null,
      bridge: 0,
      pinned: false,
    });
  });

  it("downloadJson saves the document under the export name", () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => {
      created.push(b);
      return "blob:x";
    });
    URL.revokeObjectURL = vi.fn();
    downloadJson('{"nodes":[]}');
    expect(click).toHaveBeenCalledOnce();
    const a = click.mock.contexts[0] as HTMLAnchorElement;
    expect(a.download).toBe(`${EXPORT_NAME}.json`);
    expect(created[0]!.type).toBe("application/json");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:x");
  });
});

describe("useGraphModel", () => {
  it("adds items next to a neighbour, adds their links once and resets", () => {
    const nodes = new Map([water, smith, acrobat].map((n) => [n.id, n]));
    const edges = new Map(links.map((e) => [e.id, e]));
    const { result, rerender } = renderHook(({ n, e }) => useGraphModel(n, e, new Set<string>()), {
      initialProps: { n: new Map<string, WNode>(), e: new Map<string, WEdge>() },
    });
    rerender({ n: nodes, e: edges });
    const g = result.current.graph;
    expect(g.order).toBe(3);
    expect(g.size).toBe(2);
    expect(g.getNodeAttributes("file:1")).toMatchObject({ label: "Water report", ntype: "file" });
    // a long label is shortened on the canvas
    const long = node("file:7", "x".repeat(50));
    rerender({ n: new Map([...nodes, [long.id, long]]), e: edges });
    expect(g.getNodeAttribute("file:7", "label")).toBe(`${"x".repeat(40)}…`);
    expect(g.size).toBe(2);
    act(() => result.current.reset());
    expect(g.order).toBe(0);
  });
});

describe("usePathFinder", () => {
  const path: PathResponse = {
    hops: 1,
    truncated: false,
    visited: 2,
    paths: [{ nodes: [water, smith], edges: [links[0]!] }],
  };
  function setup(response: PathResponse | null) {
    // data.run calls the API and reports failures; here it answers with the given response
    const data = {
      run: vi.fn(async () => response),
      merge: vi.fn(),
    } as unknown as GraphData;
    const onFound = vi.fn();
    const hook = renderHook(() => usePathFinder(data, false, onFound));
    return { data, onFound, hook };
  }

  it("finds paths between both ends, merges them and shows the first", async () => {
    const { data, onFound, hook } = setup(path);
    act(() => hook.result.current.setEnd("from", { key: "file:1", label: "Water report" }));
    act(() => hook.result.current.setEnd("to", { key: "person:2", label: "Smith, John" }));
    await act(() => hook.result.current.find());
    expect(hook.result.current.result).toBe(path);
    expect(hook.result.current.active).toBe(0);
    expect(hook.result.current.highlight).toEqual({
      nodes: new Set(["file:1", "person:2"]),
      edges: new Set(["e1"]),
    });
    expect(data.merge).toHaveBeenCalledWith({ nodes: [water, smith], edges: [links[0]] });
    expect(onFound).toHaveBeenCalledOnce();
    // changing an end makes the result stale
    act(() => hook.result.current.setEnd("to", null));
    expect(hook.result.current.result).toBeNull();
    expect(hook.result.current.highlight).toBeNull();
  });

  it("does nothing without both ends, and shows no path when none is found", async () => {
    const { data, onFound, hook } = setup({ ...path, paths: [] });
    await act(() => hook.result.current.find());
    expect(data.run).not.toHaveBeenCalled();
    act(() => hook.result.current.setEnd("from", { key: "file:1", label: "Water report" }));
    act(() => hook.result.current.setEnd("to", { key: "file:4", label: "Budget" }));
    await act(() => hook.result.current.find());
    expect(hook.result.current.active).toBeNull();
    expect(data.merge).not.toHaveBeenCalled();
    expect(onFound).toHaveBeenCalledOnce();
    act(() => hook.result.current.clear());
    expect([hook.result.current.from, hook.result.current.to, hook.result.current.result]).toEqual([
      null,
      null,
      null,
    ]);
  });
});

describe("GraphWorkspace", () => {
  function serve() {
    return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/graph/expand"))
        return json({ nodes: [water, smith, acrobat], edges: links, more: {} });
      if (url.startsWith("/api/graph/path"))
        return json({
          hops: 1,
          truncated: false,
          visited: 2,
          paths: [{ nodes: [water, smith], edges: [links[0]] }],
        });
      return json({ error: "not found" }, 404);
    });
  }

  it("seeds from the URL, selects the seed and lists what is in view", async () => {
    const user = userEvent.setup();
    serve();
    render(<GraphWorkspace seeds={["file:1"]} />);
    await waitFor(() =>
      expect(screen.getByTestId("graph-stats")).toHaveTextContent("3 items · 2 links shown"),
    );
    expect(screen.getByTestId("node-details")).toHaveTextContent("Water report");
    expect(screen.getByRole("img")).toHaveAccessibleName(
      "Link graph with 3 items and 2 links. Use the List tab for a keyboard-accessible view.",
    );
    // the canvas reducers: the selected item is highlighted, an unknown link is hidden
    expect(canvas.props!.nodeReducer("file:1", {})).toMatchObject({ highlighted: true });
    expect(canvas.props!.edgeReducer("nope", {})).toEqual({ hidden: true });

    await user.click(screen.getByRole("tab", { name: "List" }));
    const list = screen.getByRole("list", { name: "Items in view" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    await user.click(within(list).getByRole("button", { name: "Smith, John" }));
    await waitFor(() =>
      expect(screen.getByTestId("node-details")).toHaveTextContent("Smith, John"),
    );
  });

  it("finds a path chosen from the details panel", async () => {
    const user = userEvent.setup();
    const fetch = serve();
    render(<GraphWorkspace seeds={["file:1"]} />);
    await waitFor(() =>
      expect(screen.getByTestId("node-details")).toHaveTextContent("Water report"),
    );
    await user.click(screen.getByRole("button", { name: "Path from" }));
    await user.click(screen.getByRole("tab", { name: "Details" }));
    act(() => canvas.props!.onNodeClick!("person:2"));
    await user.click(screen.getByRole("button", { name: "Path to" }));
    await user.click(screen.getByRole("button", { name: "Find path" }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/graph/path?from=file%3A1&to=person%3A2&hops=4&generic=0",
        undefined,
      ),
    );
    expect(screen.getByRole("tab", { name: "Path" })).toHaveAttribute("aria-selected", "true");
    // the path is drawn: its items stand out, the rest is faded
    await waitFor(() =>
      expect(canvas.props!.nodeReducer("software:3", {})).toMatchObject({ label: "" }),
    );
  });

  it("clears the workspace back to its empty state", async () => {
    const user = userEvent.setup();
    serve();
    render(<GraphWorkspace seeds={["file:1"]} />);
    await waitFor(() =>
      expect(screen.getByTestId("graph-stats")).toHaveTextContent("3 items · 2 links shown"),
    );
    await user.click(screen.getByRole("button", { name: "Clear the workspace" }));
    expect(screen.getByTestId("graph-stats")).toHaveTextContent("0 items · 0 links shown");
    expect(screen.getByText("Start from a file or a person")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear selection" })).toBeNull();
  });
});
