import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { memoryNeighbors, shortestPaths } from "../src/graph/paths";

const E = (id: string, a: string, b: string) => ({ id, a, b });
//   f1 —e1— alice —e2— f2 —e3— acrobat —e4— f3
//    \______________e5 (duplicate)___________/
const g = [
  E("e1", "f1", "alice"),
  E("e2", "alice", "f2"),
  E("e3", "f2", "acrobat"),
  E("e4", "acrobat", "f3"),
  E("e6", "f9", "bob"),
];

describe("shortestPaths", () => {
  it("finds the shortest chain with the edges that make it", async () => {
    const r = await shortestPaths(["f1"], ["f3"], memoryNeighbors(g));
    expect(r.hops).toBe(4);
    expect(r.paths).toEqual([
      { nodes: ["f1", "alice", "f2", "acrobat", "f3"], edges: ["e1", "e2", "e3", "e4"] },
    ]);
  });
  it("prefers a shorter alternative and can return several equally short paths", async () => {
    const withDup = [...g, E("e5", "f1", "f3")];
    expect((await shortestPaths(["f1"], ["f3"], memoryNeighbors(withDup))).paths).toEqual([
      { nodes: ["f1", "f3"], edges: ["e5"] },
    ]);
    const diamond = [E("a", "s", "x"), E("b", "x", "t"), E("c", "s", "y"), E("d", "y", "t")];
    const r = await shortestPaths(["s"], ["t"], memoryNeighbors(diamond), { maxPaths: 5 });
    expect(r.hops).toBe(2);
    expect(r.paths.map((p) => p.nodes.join(">")).sort()).toEqual(["s>x>t", "s>y>t"]);
  });
  it("respects the hop limit and reports no path between separate components", async () => {
    expect((await shortestPaths(["f1"], ["f3"], memoryNeighbors(g), { maxHops: 3 })).paths).toEqual(
      [],
    );
    const none = await shortestPaths(["f1"], ["bob"], memoryNeighbors(g));
    expect(none).toMatchObject({ paths: [], hops: null, truncated: false });
  });
  it("accepts several start nodes (e.g. all spellings of one person)", async () => {
    const r = await shortestPaths(["zzz", "alice"], ["acrobat"], memoryNeighbors(g));
    expect(r.paths[0]!.nodes).toEqual(["alice", "f2", "acrobat"]);
    expect((await shortestPaths(["f2"], ["f2"], memoryNeighbors(g))).hops).toBe(0);
  });
  it("stops when the visit budget is exhausted", async () => {
    const star = Array.from({ length: 50 }, (_, i) => E(`s${i}`, "hub", `leaf${i}`));
    const r = await shortestPaths(
      ["leaf0"],
      ["nowhere"],
      memoryNeighbors([...star, E("x", "nowhere", "island")]),
      {
        maxVisited: 10,
      },
    );
    expect(r.truncated).toBe(true);
  });

  it("agrees with a plain BFS on random graphs (property)", async () => {
    const plainBfs = (edges: { a: string; b: string }[], s: string, t: string) => {
      const dist = new Map([[s, 0]]);
      const q = [s];
      while (q.length) {
        const u = q.shift()!;
        for (const e of edges) {
          const v = e.a === u ? e.b : e.b === u ? e.a : null;
          if (v !== null && !dist.has(v)) {
            dist.set(v, dist.get(u)! + 1);
            q.push(v);
          }
        }
      }
      return dist.get(t) ?? null;
    };
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.tuple(fc.integer({ min: 0, max: 9 }), fc.integer({ min: 0, max: 9 })), {
          maxLength: 25,
        }),
        async (pairs) => {
          const edges = pairs
            .filter(([a, b]) => a !== b)
            .map(([a, b], i) => E(`e${i}`, `n${a}`, `n${b}`));
          const want = plainBfs(edges, "n0", "n9");
          const r = await shortestPaths(["n0"], ["n9"], memoryNeighbors(edges), {
            maxHops: 9,
            maxPaths: 4,
          });
          expect(r.hops).toBe(want);
          for (const p of r.paths) {
            expect(p.nodes[0]).toBe("n0");
            expect(p.nodes.at(-1)).toBe("n9");
            expect(p.edges).toHaveLength(want!);
            // every consecutive pair is joined by the named edge
            p.edges.forEach((id, i) => {
              const e = edges.find((x) => x.id === id)!;
              expect([e.a, e.b].sort()).toEqual([p.nodes[i], p.nodes[i + 1]].sort());
            });
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
