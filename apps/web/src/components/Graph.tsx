"use client";

import { useEffect, useRef, useState } from "react";
import type { CoseLayoutOptions, Core } from "cytoscape";
import { Sparkles } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { EvidenceChips } from "@/components/EvidenceChips";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { themeColors } from "@/lib/colors";
import { explanationNote } from "@/lib/labels";
import { useEdgeExplanation } from "@/lib/useEdgeExplanation";

interface GNode {
  id: string;
  type: string;
  label: string;
  generic: boolean;
  ref: number;
}
interface GEdge {
  id: string;
  source: string;
  target: string;
  rule: string;
  generic: boolean;
  edge_id: number | null;
}
interface EdgeInfo {
  id: number;
  rule: string;
  source_label: string;
  target_label: string;
  generic: boolean;
  evidence: {
    fields: { file_id?: number; field: string; value: string }[];
    detail?: Record<string, unknown>;
  };
  explanation: string | null;
  explanation_source: string | null;
}

/** Node colours come from theme tokens so the graph follows light/dark mode. */
const NODE_TOKENS = {
  file: "--node-file",
  person: "--node-person",
  software: "--node-software",
  device: "--node-device",
  fg: "--foreground",
  muted: "--muted-foreground",
  line: "--border",
  strong: "--destructive",
  ring: "--ring",
} as const;
const NODE_TYPES = ["file", "person", "software", "device"] as const;
const RULE_LABEL: Record<string, string> = {
  authored_by: "author",
  last_modified_by: "last editor",
  created_with: "software",
  captured_with: "camera",
  duplicate_of: "duplicate",
  created_near: "created ≤10 min apart",
  same_person: "same person",
};

function hrefFor(n: GNode): string {
  if (n.type === "file") return `/files/${n.ref}`;
  if (n.type === "person") return `/people/person-${n.ref}`;
  return `/hubs/${n.type}/${n.ref}`;
}

/** Interactive 2-hop neighbourhood (US-5). Clicking an edge shows the metadata fields behind it (US-3). */
export default function Graph({ start }: { start: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const [generic, setGeneric] = useState(false);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [counts, setCounts] = useState({ nodes: 0, edges: 0 });
  const [edge, setEdge] = useState<EdgeInfo | null>(null);
  const {
    busy: explaining,
    error: explainError,
    explain: fetchExplanation,
    clearError,
  } = useEdgeExplanation<EdgeInfo>();
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setState("loading");
      const [cytoscape, res] = await Promise.all([
        import("cytoscape"),
        fetch(`/api/graph?node=${encodeURIComponent(start)}&generic=${generic ? 1 : 0}`),
      ]);
      if (!res.ok) return setState("error");
      const data = (await res.json()) as { nodes: GNode[]; edges: GEdge[] };
      if (cancelled || !ref.current) return;
      const C = themeColors(NODE_TOKENS);
      const COLORS: Record<string, string> = C;
      setCounts({ nodes: data.nodes.length, edges: data.edges.length });
      cyRef.current?.destroy();
      const cy = cytoscape.default({
        container: ref.current,
        elements: [
          ...data.nodes.map((n) => ({
            data: {
              ...n,
              color: COLORS[n.type] ?? C.muted,
              isStart: n.id === start || (start.startsWith("identity") && n.type === "person"),
            },
          })),
          ...data.edges.map((e) => ({ data: { ...e, label: RULE_LABEL[e.rule] ?? e.rule } })),
        ],
        style: [
          {
            selector: "node",
            style: {
              "background-color": "data(color)",
              label: "data(label)",
              "font-size": 9,
              "text-wrap": "ellipsis",
              "text-max-width": "110px",
              width: 14,
              height: 14,
              color: C.fg,
            },
          },
          {
            selector: "node[?isStart]",
            style: { width: 24, height: 24, "border-width": 3, "border-color": C.ring },
          },
          { selector: "node[?generic]", style: { opacity: 0.45 } },
          {
            selector: "edge",
            style: {
              width: 1.5,
              "line-color": C.line,
              "curve-style": "bezier",
              label: "data(label)",
              "font-size": 7,
              color: C.muted,
              "text-rotation": "autorotate",
            },
          },
          {
            selector: "edge[rule = 'created_near'], edge[rule = 'duplicate_of']",
            style: { "line-color": C.strong, width: 2.5 },
          },
          {
            selector: "edge[rule = 'same_person']",
            style: { "line-style": "dashed", "line-color": C.person },
          },
          { selector: "edge:selected", style: { "line-color": C.ring, width: 3 } },
        ],
        layout: {
          name: "cose",
          animate: false,
          nodeRepulsion: () => 9000,
          idealEdgeLength: () => 70,
        } satisfies CoseLayoutOptions,
      });
      cy.on("tap", "node", (evt) => {
        const n = evt.target.data() as GNode;
        window.location.href = hrefFor(n);
      });
      cy.on("tap", "edge", async (evt) => {
        const e = evt.target.data() as GEdge;
        clearError();
        if (!e.edge_id) {
          setEdge({
            id: 0,
            rule: "same_person",
            source_label: cy.getElementById(e.source).data("label"),
            target_label: cy.getElementById(e.target).data("label"),
            generic: false,
            evidence: {
              fields: [],
              detail: {
                note: "Name variants merged by identity resolution (see the profile page for the model decision).",
              },
            },
            explanation: null,
            explanation_source: null,
          });
          return;
        }
        const r = await fetch(`/api/edges/${e.edge_id}`);
        if (r.ok) setEdge((await r.json()) as EdgeInfo);
      });
      cyRef.current = cy;
      setState("ready");
    })().catch(() => setState("error"));
    return () => {
      cancelled = true;
    };
  }, [start, generic, resolvedTheme, clearError]);

  async function explain() {
    if (!edge) return;
    const explained = await fetchExplanation(edge.id);
    // the analyst may have clicked another link meanwhile: only the edge that was explained takes the answer
    if (explained) setEdge((cur) => (cur && cur.id === explained.id ? explained : cur));
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <ul className="flex flex-wrap items-center gap-3" aria-label="Legend">
              {NODE_TYPES.map((k) => (
                <li key={k} className="flex items-center gap-1.5 capitalize">
                  <span
                    className="size-2.5 rounded-full"
                    style={{ background: `var(--node-${k})` }}
                    aria-hidden
                  />
                  {k}
                </li>
              ))}
            </ul>
            <div className="flex items-center gap-2">
              <Checkbox
                id={`generic-${start}`}
                checked={generic}
                onCheckedChange={(v) => setGeneric(v === true)}
              />
              <Label htmlFor={`generic-${start}`} className="text-xs font-normal">
                Show generic values
              </Label>
            </div>
            <span className="text-muted-foreground" aria-live="polite">
              {counts.nodes} nodes, {counts.edges} links
              {state === "loading" ? " · loading…" : state === "error" ? " · failed to load" : ""}
            </span>
          </div>
        </CardHeader>
        <CardContent className="px-4">
          <div
            ref={ref}
            className="h-[460px] w-full rounded-lg border bg-muted/30"
            data-testid="graph"
            role="img"
            aria-label="Two-hop neighbourhood graph. Click a link to see why it exists, or a node to open it."
          />
        </CardContent>
      </Card>
      <Card className="gap-3 py-4" data-testid="edge-panel">
        <CardHeader className="px-4">
          <CardTitle className="text-base">Why are these connected?</CardTitle>
          {!edge ? (
            <CardDescription>
              Click a link in the graph to see the metadata fields that created it. Click a node to
              open it.
            </CardDescription>
          ) : null}
        </CardHeader>
        {edge ? (
          <CardContent className="space-y-3 px-4 text-sm">
            <p>
              <span className="font-medium">{edge.source_label}</span>
              <span className="text-muted-foreground"> → </span>
              <span className="font-medium">{edge.target_label}</span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="secondary">{RULE_LABEL[edge.rule] ?? edge.rule}</Badge>
              {edge.generic ? <Badge variant="outline">generic value</Badge> : null}
            </div>
            <EvidenceChips evidence={edge.evidence} max={10} />
            {edge.evidence.fields.some((f) => f.file_id) ? (
              <p className="text-xs text-muted-foreground">
                From file{" "}
                {[...new Set(edge.evidence.fields.map((f) => f.file_id).filter(Boolean))].map(
                  (id, i) => (
                    <span key={id}>
                      {i ? ", " : ""}
                      <Link className="underline" href={`/files/${id}`}>
                        #{id}
                      </Link>
                    </span>
                  ),
                )}
              </p>
            ) : null}
            {edge.evidence.detail ? (
              <p className="text-xs text-muted-foreground">
                {Object.entries(edge.evidence.detail)
                  .map(([k, v]) => `${k}: ${String(v)}`)
                  .join(" · ")}
              </p>
            ) : null}
            {edge.id ? (
              edge.explanation ? (
                <p data-testid="explanation" className="rounded-md border bg-accent/40 p-3">
                  <Sparkles className="mr-1 inline size-3.5 text-primary" aria-hidden />
                  {edge.explanation}{" "}
                  <span className="text-xs text-muted-foreground">
                    ({explanationNote(edge.explanation_source)})
                  </span>
                </p>
              ) : (
                <div className="space-y-2">
                  <Button variant="outline" size="sm" onClick={explain} disabled={explaining}>
                    <Sparkles className="size-4" aria-hidden />
                    {explaining ? "Explaining…" : "Explain in plain English"}
                  </Button>
                  {explainError ? (
                    <p
                      role="alert"
                      className="rounded-md bg-warning px-2 py-1 text-xs text-warning-foreground"
                    >
                      {explainError}
                    </p>
                  ) : null}
                </div>
              )
            ) : null}
            <p className="rounded-md bg-warning px-3 py-2 text-xs text-warning-foreground">
              A lead to verify, not a conclusion.
            </p>
          </CardContent>
        ) : null}
      </Card>
    </div>
  );
}
