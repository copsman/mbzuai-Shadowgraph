import { describe, expect, it } from "vitest";
import {
  buildGraphFacts,
  explainGraph,
  groupNameGrounded,
  templateGraphSummary,
  type FactEdge,
  type FactNode,
} from "../src/graph/explain";
import type { OpenAiJson } from "../src/openai/client";

const nodes: FactNode[] = [
  { id: "file:1", type: "file", label: "Water report", created_at: "2004-03-01", org: "EPA" },
  { id: "file:2", type: "file", label: "Water budget", created_at: "2006-01-01", org: "EPA" },
  {
    id: "file:3",
    type: "file",
    label: "Copy of water report",
    created_at: "2004-03-01",
    org: "EPA",
  },
  { id: "person:7", type: "person", label: "Smith, John" },
  { id: "software:4", type: "software", label: "Acrobat Distiller 5" },
  { id: "software:5", type: "software", label: "Microsoft Word", generic: true },
];
const edges: FactEdge[] = [
  { source: "file:1", target: "person:7", rule: "authored_by" },
  { source: "file:2", target: "person:7", rule: "authored_by" },
  { source: "file:3", target: "person:7", rule: "authored_by" },
  { source: "file:1", target: "software:4", rule: "created_with" },
  { source: "file:2", target: "software:5", rule: "created_with" },
  { source: "file:3", target: "file:1", rule: "duplicate_of" },
];
const communities = {
  "file:1": 0,
  "file:2": 0,
  "file:3": 0,
  "person:7": 0,
  "software:4": 1,
  "software:5": 1,
};

const fakeLlm = (value: unknown) =>
  ({
    model: "gpt-test",
    complete: async () => ({ value, hit: false, latencyMs: 1 }),
  }) as unknown as OpenAiJson;

describe("buildGraphFacts", () => {
  const f = buildGraphFacts(nodes, edges, communities);
  it("counts items and link types and finds the most connected non-generic item", () => {
    expect(f.counts).toEqual({ files: 3, people: 1, software: 2, devices: 0, links: 6 });
    expect(f.link_types[0]).toEqual({ rule: "author", links: 3 });
    expect(f.most_connected[0]).toEqual({
      key: "person:7",
      label: "Smith, John",
      type: "person",
      links: 3,
    });
    expect(f.most_connected.map((m) => m.key)).not.toContain("software:5");
    expect(f.duplicates).toBe(1);
    expect(f.years).toBe("2004–2006");
  });
  it("describes groups of at least three items by members, organizations and software", () => {
    expect(f.groups).toEqual([
      {
        id: 0,
        size: 4,
        members: ["Smith, John", "Water report", "Copy of water report", "Water budget"],
        organizations: ["EPA"],
        software: ["Acrobat Distiller 5"],
        years: "2004–2006",
      },
    ]);
  });
  it("ignores edges to nodes outside the view", () => {
    expect(buildGraphFacts(nodes.slice(0, 1), edges).most_connected).toEqual([]);
  });
});

describe("explainGraph", () => {
  const facts = buildGraphFacts(nodes, edges, communities);
  it("uses the template without a model, and the template is itself grounded", async () => {
    const r = await explainGraph(facts, null);
    expect(r.source).toBe("template");
    expect(r.summary).toContain('"Smith, John" with 3 links');
    expect(r.groups).toEqual([{ id: 0, name: "EPA", source: "template" }]);
    expect(r.entities).toEqual([{ key: "person:7", label: "Smith, John" }]);
  });
  it("keeps a grounded AI summary and grounded group names", async () => {
    const r = await explainGraph(
      facts,
      fakeLlm({
        summary: 'Three files by "Smith, John" form one group; one file is an exact duplicate.',
        groups: [{ id: 0, name: "EPA water reports" }],
      }),
    );
    expect(r).toMatchObject({
      source: "gpt-test",
      grounded: true,
      groups: [{ id: 0, name: "EPA water reports", source: "gpt-test" }],
    });
    expect(r.entities[0]!.key).toBe("person:7");
  });
  it("replaces invented facts and names with the template", async () => {
    const r = await explainGraph(
      facts,
      fakeLlm({
        summary: "Mary Jones leaked 12 files in 1999.",
        groups: [{ id: 0, name: "Secret leakers" }],
      }),
    );
    expect(r.source).toBe("template");
    expect(r.grounded).toBe(false);
    expect(r.unsupported).toEqual(expect.arrayContaining(["12", "1999", "Mary Jones"]));
    expect(r.summary).toBe(templateGraphSummary(facts));
    expect(r.groups[0]).toEqual({ id: 0, name: "EPA", source: "template" });
  });
  it("accepts only group names built from the group's own words", () => {
    const g = facts.groups[0]!;
    expect(groupNameGrounded("Acrobat water files", g)).toBe(true);
    expect(groupNameGrounded("Budget team", g)).toBe(true);
    expect(groupNameGrounded("Finance department", g)).toBe(false);
    expect(groupNameGrounded("", g)).toBe(false);
  });
});
