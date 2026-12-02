import { describe, expect, it } from "vitest";
import {
  analyse,
  buildGraph,
  defaultFilters,
  exportJson,
  fileYear,
  seededRandom,
  topBrokers,
  visibleSets,
  yearRange,
  type WEdge,
  type WNode,
} from "@/lib/graph/analysis";

const N = (id: string, extra: Partial<WNode> = {}): WNode => ({
  id,
  type: id.split(":")[0]!,
  label: id,
  generic: false,
  ref: 1,
  ...extra,
});
const E = (
  id: string,
  source: string,
  target: string,
  rule = "authored_by",
  generic = false,
): WEdge => ({ id, source, target, rule, generic, edge_id: 1 });

// two triangles of files around two people, bridged by one software hub
const nodes = [
  N("file:1", { created_at: "2001-05-01" }),
  N("file:2", { created_at: "2003-01-01" }),
  N("file:3", { created_at: null }),
  N("person:1"),
  N("file:4", { created_at: "2007-01-01" }),
  N("file:5", { created_at: "1601-01-01" }),
  N("person:2"),
  N("software:1"),
  N("software:9", { generic: true }),
];
const edges = [
  E("a", "file:1", "person:1"),
  E("b", "file:2", "person:1"),
  E("c", "file:3", "person:1"),
  E("d", "file:4", "person:2"),
  E("e", "file:5", "person:2"),
  E("f", "file:3", "software:1", "created_with"),
  E("g", "file:4", "software:1", "created_with"),
  E("h", "file:1", "software:9", "created_with", true),
];
const nodeMap = new Map(nodes.map((n) => [n.id, n]));
const edgeMap = new Map(edges.map((e) => [e.id, e]));

describe("graph analysis", () => {
  it("builds an undirected graph and ignores dangling or duplicate edges", () => {
    const g = buildGraph(nodes, [
      ...edges,
      E("a", "file:1", "person:1"),
      E("x", "file:1", "nowhere"),
    ]);
    expect(g.order).toBe(9);
    expect(g.size).toBe(8);
  });
  it("reads plausible file years only", () => {
    expect(fileYear({ created_at: "2004-02-01T00:00:00Z" })).toBe(2004);
    expect(fileYear({ created_at: "1601-01-01" })).toBeNull();
    expect(fileYear({ created_at: null })).toBeNull();
    expect(yearRange(nodes)).toEqual([2001, 2007]);
    expect(yearRange([N("person:1")])).toBeNull();
  });
  it("finds the two groups and the bridge between them, deterministically", () => {
    const g = buildGraph(
      nodes,
      edges.filter((e) => !e.generic),
    );
    const a = analyse(g);
    expect(a.communities["file:1"]).toBe(a.communities["person:1"]);
    expect(a.communities["file:5"]).toBe(a.communities["person:2"]);
    expect(a.communities["person:1"]).not.toBe(a.communities["person:2"]);
    expect(a.communitySizes[0]![1]).toBeGreaterThanOrEqual(a.communitySizes.at(-1)![1]);
    expect(analyse(g).communities).toEqual(a.communities);
    expect(a.degree["person:1"]).toBe(3);
    const brokers = topBrokers(a, nodeMap, 2).map((b) => b.node.id);
    expect(brokers).toContain("software:1");
  });
  it("handles an empty graph", () => {
    expect(analyse(buildGraph([N("file:1")], []))).toMatchObject({ degree: { "file:1": 0 } });
  });
  it("seeded random numbers repeat", () => {
    const a = seededRandom(1);
    const b = seededRandom(1);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe("filters", () => {
  it("hide generic values by default and show them on request", () => {
    const f = defaultFilters();
    expect(visibleSets(nodeMap, edgeMap, f).edges.has("h")).toBe(false);
    expect(visibleSets(nodeMap, edgeMap, f).nodes.has("software:9")).toBe(false);
    expect(visibleSets(nodeMap, edgeMap, { ...f, showGeneric: true }).edges.has("h")).toBe(true);
  });
  it("filter files by year, treat implausible dates as undated, and drop hubs left alone", () => {
    const f = { ...defaultFilters(), years: [2000, 2004] as [number, number] };
    const v = visibleSets(nodeMap, edgeMap, f);
    expect([...v.nodes].filter((n) => n.startsWith("file:")).sort()).toEqual([
      "file:1",
      "file:2",
      "file:3",
      "file:5",
    ]);
    expect(v.nodes.has("file:4")).toBe(false); // 2007
    const strict = visibleSets(nodeMap, edgeMap, { ...f, includeUndated: false });
    expect([...strict.nodes].filter((n) => n.startsWith("file:")).sort()).toEqual([
      "file:1",
      "file:2",
    ]);
    expect(strict.nodes.has("person:2")).toBe(false); // none of its files is left
    expect(strict.nodes.has("person:1")).toBe(true);
  });
  it("filter by link type, node type and hidden nodes, keeping selected hubs", () => {
    const f = defaultFilters();
    f.rules.delete("created_with");
    const v = visibleSets(nodeMap, edgeMap, f);
    expect(v.edges.has("f")).toBe(false);
    expect(v.nodes.has("software:1")).toBe(false);
    expect(visibleSets(nodeMap, edgeMap, f, new Set(["software:1"])).nodes.has("software:1")).toBe(
      true,
    );
    const g = defaultFilters();
    g.types.delete("person");
    g.hidden.add("file:2");
    const w = visibleSets(nodeMap, edgeMap, g);
    expect(w.nodes.has("person:1")).toBe(false);
    expect(w.nodes.has("file:2")).toBe(false);
    expect(w.edges.has("a")).toBe(false);
  });
  it("exports what is visible, with groups and a reminder", () => {
    const v = visibleSets(nodeMap, edgeMap, defaultFilters());
    const json = JSON.parse(exportJson(nodeMap, edgeMap, v, analyse(buildGraph(nodes, edges))));
    expect(json.note).toMatch(/leads to verify/);
    expect(json.nodes.length).toBe(v.nodes.size);
    expect(json.edges.length).toBe(v.edges.size);
    expect(json.nodes[0]).toHaveProperty("group");
  });
});
