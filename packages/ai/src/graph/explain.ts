import { z } from "zod";
import type { OpenAiJson } from "../openai/client";
import { groundingCheck } from "../nl2sql/grounding";
import { nullOnMalformed } from "../output";

/**
 * "Explain this graph" (US-17): code turns the visible subgraph into a small set of facts; GPT writes a short
 * summary and names the groups from those facts only. Every sentence is checked with groundingCheck and every
 * group name must use words from its own facts; otherwise the deterministic template text is shown.
 */
export const GRAPH_EXPLAIN_PROMPT_VERSION = "graph-explain-v1";

/** The model's answer, validated with zod (the JSON schema the API enforces is in explainGraph). */
export const GraphExplanationOutput = z.object({
  summary: z.string(),
  groups: z.array(z.object({ id: z.number().int(), name: z.string() })),
});

export interface FactNode {
  id: string;
  type: string;
  label: string;
  generic?: boolean;
  created_at?: string | null;
  org?: string | null;
}
export interface FactEdge {
  source: string;
  target: string;
  rule: string;
}

export interface GraphFacts {
  counts: { files: number; people: number; software: number; devices: number; links: number };
  link_types: { rule: string; links: number }[];
  most_connected: { key: string; label: string; type: string; links: number }[];
  groups: {
    id: number;
    size: number;
    members: string[];
    organizations: string[];
    software: string[];
    years: string | null;
  }[];
  duplicates: number;
  work_sessions: number;
  years: string | null;
}

const RULE_WORDS: Record<string, string> = {
  authored_by: "author",
  last_modified_by: "last-editor",
  created_with: "software",
  captured_with: "camera",
  duplicate_of: "duplicate",
  created_near: "work-session",
  same_person: "same-person",
};

function yearSpan(dates: (string | null | undefined)[]): string | null {
  const ys = dates
    .map((d) => (d ? Number(String(d).slice(0, 4)) : NaN))
    .filter((y) => y >= 1985 && y <= 2010)
    .sort((a, b) => a - b);
  if (!ys.length) return null;
  return ys[0] === ys[ys.length - 1] ? String(ys[0]) : `${ys[0]}–${ys[ys.length - 1]}`;
}

const top = (xs: string[], n: number) =>
  [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([x]) => x);

/** Deterministic, size-bounded description of a subgraph (the only thing the model sees). */
export function buildGraphFacts(
  nodes: FactNode[],
  edges: FactEdge[],
  communities: Record<string, number> = {},
): GraphFacts {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const degree = new Map<string, number>();
  const neighbours = new Map<string, Set<string>>();
  for (const e of edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) continue;
    degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
    degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
    neighbours.set(e.source, (neighbours.get(e.source) ?? new Set()).add(e.target));
    neighbours.set(e.target, (neighbours.get(e.target) ?? new Set()).add(e.source));
  }
  const count = (t: string) => nodes.filter((n) => n.type === t).length;
  const ruleCounts = top(
    edges.map((e) => e.rule),
    10,
  ).map((rule) => ({
    rule: RULE_WORDS[rule] ?? rule,
    links: edges.filter((e) => e.rule === rule).length,
  }));
  // ties: people, then software and cameras, then files (hubs say more about who and how)
  const typeRank: Record<string, number> = { person: 0, software: 1, device: 2, file: 3 };
  const mostConnected = [...degree]
    .filter(([k]) => !byId.get(k)!.generic)
    .sort(
      (a, b) =>
        b[1] - a[1] ||
        (typeRank[byId.get(a[0])!.type] ?? 9) - (typeRank[byId.get(b[0])!.type] ?? 9) ||
        a[0].localeCompare(b[0]),
    )
    .slice(0, 5)
    .map(([k, links]) => ({ key: k, label: byId.get(k)!.label, type: byId.get(k)!.type, links }));

  const members = new Map<number, FactNode[]>();
  for (const n of nodes) {
    const c = communities[n.id];
    if (c === undefined) continue;
    members.set(c, [...(members.get(c) ?? []), n]);
  }
  const groups = [...members]
    .filter(([, ms]) => ms.length >= 3)
    .sort((a, b) => b[1].length - a[1].length || a[0] - b[0])
    .slice(0, 6)
    .map(([id, ms]) => {
      const files = ms.filter((m) => m.type === "file");
      const sw = ms.filter((m) => m.type === "software" && !m.generic).map((m) => m.label);
      // software a group's files use, even when the software node itself sits in another group
      const swNear = files.flatMap((f) =>
        [...(neighbours.get(f.id) ?? [])]
          .map((k) => byId.get(k)!)
          .filter((x) => x.type === "software" && !x.generic)
          .map((x) => x.label),
      );
      return {
        id,
        size: ms.length,
        members: [...ms]
          .sort(
            (a, b) =>
              (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || a.label.localeCompare(b.label),
          )
          .slice(0, 6)
          .map((m) => m.label),
        organizations: top(
          files.map((f) => f.org).filter((o): o is string => !!o),
          3,
        ),
        software: top([...sw, ...swNear], 3),
        years: yearSpan(files.map((f) => f.created_at)),
      };
    });
  return {
    counts: {
      files: count("file"),
      people: count("person"),
      software: count("software"),
      devices: count("device"),
      links: edges.length,
    },
    link_types: ruleCounts,
    most_connected: mostConnected,
    groups,
    duplicates: edges.filter((e) => e.rule === "duplicate_of").length,
    work_sessions: edges.filter((e) => e.rule === "created_near").length,
    years: yearSpan(nodes.filter((n) => n.type === "file").map((n) => n.created_at)),
  };
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** Template summary: always correct, used as fallback and as the baseline the AI text is compared with. */
export function templateGraphSummary(f: GraphFacts): string {
  const parts = [
    f.counts.files && plural(f.counts.files, "file"),
    f.counts.people && plural(f.counts.people, "person", "people"),
    f.counts.software && plural(f.counts.software, "software product"),
    f.counts.devices && plural(f.counts.devices, "camera"),
  ].filter(Boolean);
  const s: string[] = [
    `The view shows ${parts.join(", ") || "no items"} joined by ${plural(f.counts.links, "link")}${f.link_types[0] ? ` (mostly ${f.link_types[0].rule} links)` : ""}${f.years ? `, with files from ${f.years}` : ""}.`,
  ];
  if (f.most_connected[0])
    s.push(
      `The most connected item is "${f.most_connected[0].label}" with ${plural(f.most_connected[0].links, "link")}.`,
    );
  if (f.groups.length > 1)
    s.push(`It splits into ${f.groups.length} groups; the largest has ${f.groups[0]!.size} items.`);
  const strong = [
    f.duplicates && plural(f.duplicates, "exact duplicate"),
    f.work_sessions && plural(f.work_sessions, "work-session link"),
  ].filter(Boolean);
  if (strong.length) s.push(`The strongest evidence: ${strong.join(" and ")}.`);
  return s.join(" ");
}

export function templateGroupName(g: GraphFacts["groups"][number]): string {
  return g.organizations[0] ?? g.software[0] ?? g.members[0] ?? `Group ${g.id + 1}`;
}

/** A group name is accepted only if its words come from that group's own facts. */
export function groupNameGrounded(name: string, g: GraphFacts["groups"][number]): boolean {
  const hay = [...g.members, ...g.organizations, ...g.software, g.years ?? ""]
    .join(" ")
    .toLowerCase();
  const words = name.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
  const filler = new Set([
    "and",
    "the",
    "for",
    "with",
    "files",
    "file",
    "group",
    "documents",
    "team",
    "authors",
    "related",
    "cluster",
  ]);
  const found = (w: string) =>
    hay.includes(w) || (w.length > 4 && w.endsWith("s") && hay.includes(w.slice(0, -1)));
  return words.length > 0 && words.every((w) => filler.has(w) || found(w));
}

export interface GraphExplanation {
  summary: string;
  source: string;
  grounded: boolean;
  unsupported: string[];
  llm_summary: string | null;
  groups: { id: number; name: string; source: string }[];
  entities: { key: string; label: string }[];
}

export async function explainGraph(
  facts: GraphFacts,
  llm: OpenAiJson | null,
): Promise<GraphExplanation> {
  const template = templateGraphSummary(facts);
  const fallbackGroups = facts.groups.map((g) => ({
    id: g.id,
    name: templateGroupName(g),
    source: "template",
  }));
  const entities = (text: string) =>
    facts.most_connected
      .filter((m) => text.toLowerCase().includes(m.label.toLowerCase()))
      .map(({ key, label }) => ({ key, label }));
  if (!llm || facts.counts.links === 0)
    return {
      summary: template,
      source: "template",
      grounded: true,
      unsupported: [],
      llm_summary: null,
      groups: fallbackGroups,
      entities: entities(template),
    };
  const answer = await nullOnMalformed(
    llm.complete({
      task: "graph-explain",
      promptVersion: GRAPH_EXPLAIN_PROMPT_VERSION,
      system:
        "You help an investigator read a link graph built from document metadata (authors, editors, software, cameras, dates). " +
        "Using ONLY the facts JSON, write 2-4 plain sentences (max 90 words): what the view contains, the most connected items, " +
        "the groups and the strongest evidence. Quote names exactly as given, use only numbers that appear in the facts, and never " +
        "guess intent or wrongdoing. Also give each group a short name (2-5 words) made only of words from that group's members, " +
        "organizations or software.",
      user: JSON.stringify(facts),
      schemaName: "graph_explanation",
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["summary", "groups"],
        properties: {
          summary: { type: "string" },
          groups: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["id", "name"],
              properties: { id: { type: "integer" }, name: { type: "string" } },
            },
          },
        },
      },
      output: GraphExplanationOutput,
    }),
  );
  // a malformed answer is treated like an ungrounded one: the template is shown
  if (!answer)
    return {
      summary: template,
      source: "template",
      grounded: false,
      unsupported: [],
      llm_summary: null,
      groups: fallbackGroups,
      entities: entities(template),
    };
  const { value } = answer;
  const check = groundingCheck(value.summary, [facts]);
  const groups = facts.groups.map((g) => {
    const named = value.groups.find((x) => x.id === g.id)?.name?.trim();
    return named && named.length <= 60 && groupNameGrounded(named, g)
      ? { id: g.id, name: named, source: llm.model }
      : { id: g.id, name: templateGroupName(g), source: "template" };
  });
  const summary = check.grounded ? value.summary : template;
  return {
    summary,
    source: check.grounded ? llm.model : "template",
    grounded: check.grounded,
    unsupported: check.unsupported,
    llm_summary: value.summary,
    groups,
    entities: entities(summary),
  };
}
