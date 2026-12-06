import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  expandNodes: vi.fn(),
  findPaths: vi.fn(),
  subgraph: vi.fn(),
  saveIdentityFeedback: vi.fn(),
};
vi.mock("@sg/db", () => db);
const rateKeys = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/server", () => ({
  db: () => "sql",
  rateLimit: (key: string) => {
    rateKeys.push(key);
    return true;
  },
  requestContext: async () => ({
    user: "e2e",
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  }),
}));
vi.mock("@/lib/ai", () => ({ ai: () => ({}) }));

const expandRoute = await import("@/app/api/graph/expand/route");
const pathRoute = await import("@/app/api/graph/path/route");
const explainRoute = await import("@/app/api/graph/explain/route");
const leadsRoute = await import("@/app/api/graph/leads/route");
const feedbackRoute = await import("@/app/api/identity-feedback/route");

const post = (body: unknown) =>
  new Request("http://x", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });

beforeEach(() => {
  Object.values(db).forEach((f) => f.mockReset());
  delete process.env.OPENAI_API_KEY;
  delete process.env.JEV_API_KEY;
});

describe("graph API routes", () => {
  it("expand validates node keys and passes options", async () => {
    db.expandNodes.mockResolvedValue({ nodes: [], edges: [], more: {} });
    expect(
      (
        await expandRoute.GET(
          new Request("http://x/api/graph/expand?nodes=file:1,identity:2&generic=1&cap=5"),
        )
      ).status,
    ).toBe(200);
    expect(db.expandNodes).toHaveBeenCalledWith("sql", ["file:1", "identity:2"], {
      includeGeneric: true,
      cap: 5,
    });
    expect(
      (await expandRoute.GET(new Request("http://x/api/graph/expand?nodes=files;drop"))).status,
    ).toBe(400);
    expect((await expandRoute.GET(new Request("http://x/api/graph/expand?nodes="))).status).toBe(
      400,
    );
  });
  it("path needs two valid ends and caps the hops", async () => {
    db.findPaths.mockResolvedValue({ hops: 2, paths: [], truncated: false, visited: 3 });
    expect(
      (await pathRoute.GET(new Request("http://x/api/graph/path?from=file:1&to=person:2&hops=3")))
        .status,
    ).toBe(200);
    expect(db.findPaths).toHaveBeenCalledWith("sql", "file:1", "person:2", {
      maxHops: 3,
      includeGeneric: false,
    });
    expect(
      (await pathRoute.GET(new Request("http://x/api/graph/path?from=file:1&to=person:2&hops=9")))
        .status,
    ).toBe(400);
    expect((await pathRoute.GET(new Request("http://x/api/graph/path?from=file:1"))).status).toBe(
      400,
    );
  });
  it("explain describes only the links the analyst sees and works without an AI key", async () => {
    db.subgraph.mockResolvedValue({
      nodes: [
        { id: "file:1", type: "file", label: "Report", generic: false, ref: 1 },
        { id: "person:2", type: "person", label: "Smith", generic: false, ref: 2 },
      ],
      edges: [
        {
          id: "e1",
          source: "file:1",
          target: "person:2",
          rule: "authored_by",
          generic: false,
          edge_id: 1,
        },
        {
          id: "e9",
          source: "file:1",
          target: "person:2",
          rule: "last_modified_by",
          generic: false,
          edge_id: 9,
        },
      ],
    });
    const res = await explainRoute.POST(
      post({ nodes: ["file:1", "person:2"], edges: ["e1"], communities: {} }),
    );
    const body = await res.json();
    expect(body.source).toBe("template");
    expect(body.facts.counts.links).toBe(1);
    expect((await explainRoute.POST(post({ nodes: ["identity:1"] }))).status).toBe(400);
  });
  it("explain has its own rate-limit counter, apart from edge explanations", async () => {
    // both used `explain:<user>`, so 15 edge explanations in a minute blocked "Explain this graph"
    db.subgraph.mockResolvedValue({ nodes: [], edges: [] });
    rateKeys.length = 0;
    await explainRoute.POST(post({ nodes: ["file:1"], edges: [], communities: {} }));
    expect(rateKeys).toContain("graph-explain:e2e");
    expect(rateKeys.some((k) => k.startsWith("explain:"))).toBe(false);
  });
  it("leads rank people by links and evidence when Jev is not configured", async () => {
    db.subgraph.mockResolvedValue({
      nodes: [
        { id: "file:1", type: "file", label: "Budget", generic: false, ref: 1 },
        { id: "file:2", type: "file", label: "Plan", generic: false, ref: 2 },
        { id: "person:2", type: "person", label: "Smith", generic: false, ref: 2 },
        { id: "person:3", type: "person", label: "Doe", generic: false, ref: 3 },
        { id: "person:4", type: "person", label: "Administrator", generic: true, ref: 4 },
      ],
      edges: [
        {
          id: "e1",
          source: "file:1",
          target: "person:2",
          rule: "authored_by",
          generic: false,
          edge_id: 1,
        },
        {
          id: "e2",
          source: "file:2",
          target: "person:2",
          rule: "last_modified_by",
          generic: false,
          edge_id: 2,
        },
        {
          id: "e3",
          source: "file:2",
          target: "person:3",
          rule: "authored_by",
          generic: false,
          edge_id: 3,
        },
      ],
    });
    const body = await (
      await leadsRoute.POST(post({ question: "Who prepared the budget?", nodes: ["file:1"] }))
    ).json();
    expect(body.source).toBe("code");
    expect(body.leads.map((l: { label: string }) => l.label)).toEqual(["Smith", "Doe"]);
    expect(body.leads[0].evidence).toEqual(['author of "Budget"', 'last editor of "Plan"']);
    expect((await leadsRoute.POST(post({ question: "x", nodes: ["file:1"] }))).status).toBe(400);
  });
  it("identity feedback validates the verdict and records who decided", async () => {
    db.saveIdentityFeedback.mockResolvedValue(5);
    const ok = await feedbackRoute.POST(
      post({ a: "smith j", b: "smith john", verdict: "different" }),
    );
    expect(await ok.json()).toEqual({ id: 5 });
    expect(db.saveIdentityFeedback).toHaveBeenCalledWith("sql", {
      a: "smith j",
      b: "smith john",
      verdict: "different",
      user_ref: "e2e",
    });
    expect((await feedbackRoute.POST(post({ a: "x", b: "x", verdict: "same" }))).status).toBe(400);
    expect((await feedbackRoute.POST(post({ a: "x", b: "y", verdict: "maybe" }))).status).toBe(400);
  });
});
