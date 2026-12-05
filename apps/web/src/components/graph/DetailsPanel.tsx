"use client";

import Link from "next/link";
import { EyeOff, Flag, Maximize2, Pin, PinOff, Route, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { EvidenceChips } from "@/components/EvidenceChips";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { WEdge, WNode } from "@/lib/graph/analysis";
import { explanationNote, fmtDate, linkLabel } from "@/lib/labels";
import { useEdgeExplanation } from "@/lib/useEdgeExplanation";

export const TYPE_NAME: Record<string, string> = {
  file: "File",
  person: "Person",
  software: "Software",
  device: "Camera",
};

export function pageHref(n: Pick<WNode, "type" | "ref" | "identity">): string {
  if (n.type === "file") return `/files/${n.ref}`;
  if (n.type === "person") return n.identity ? `/people/${n.identity}` : `/people/person-${n.ref}`;
  return `/hubs/${n.type}/${n.ref}`;
}

interface EdgeInfo {
  id: number;
  evidence: unknown;
  explanation: string | null;
  explanation_source: string | null;
}

function EdgeDetails({ edge, source, target }: { edge: WEdge; source?: WNode; target?: WNode }) {
  const [info, setInfo] = useState<EdgeInfo | null>(null);
  const { busy, error, explain: fetchExplanation } = useEdgeExplanation<EdgeInfo>();
  useEffect(() => {
    setInfo(null);
    if (!edge.edge_id) return;
    let live = true;
    fetch(`/api/edges/${edge.edge_id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => live && setInfo(j as EdgeInfo | null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [edge.edge_id]);
  const explain = async () => {
    if (!edge.edge_id) return;
    const explained = await fetchExplanation(edge.edge_id);
    if (explained) setInfo(explained);
  };
  return (
    <div className="space-y-3 text-sm" data-testid="edge-details">
      <p>
        <span className="font-medium">{source?.label ?? edge.source}</span>
        <span className="text-muted-foreground"> — </span>
        <span className="font-medium">{target?.label ?? edge.target}</span>
      </p>
      <div className="flex flex-wrap gap-1.5">
        <Badge variant="secondary">{linkLabel(edge.rule)}</Badge>
        {edge.generic ? <Badge variant="outline">generic value</Badge> : null}
      </div>
      {edge.rule === "same_person" ? (
        <p className="text-xs text-muted-foreground">
          Two spellings merged into one person by identity resolution (see the person page for the
          decision).
        </p>
      ) : (
        <EvidenceChips evidence={info?.evidence ?? edge.evidence ?? {}} max={10} />
      )}
      {edge.edge_id ? (
        info?.explanation ? (
          <p className="rounded-md border bg-accent/40 p-2.5 text-sm" data-testid="explanation">
            <Sparkles className="mr-1 inline size-3.5 text-primary" aria-hidden />
            {info.explanation}{" "}
            <span className="text-xs text-muted-foreground">
              ({explanationNote(info.explanation_source)})
            </span>
          </p>
        ) : (
          <div className="space-y-2">
            <Button variant="outline" size="sm" onClick={explain} disabled={busy || !info}>
              <Sparkles className="size-4" aria-hidden />{" "}
              {busy ? "Explaining…" : "Explain in plain English"}
            </Button>
            {error ? (
              <p
                role="alert"
                className="rounded-md bg-warning px-2 py-1 text-xs text-warning-foreground"
              >
                {error}
              </p>
            ) : null}
          </div>
        )
      ) : null}
    </div>
  );
}

export interface NodeSelection {
  node: WNode;
  links: number;
  more: number;
  group?: { id: number; name: string } | null;
  bridge: number;
  pinned: boolean;
}

/** The selected item: what it is, why it is linked, and what to do next. */
export function DetailsPanel({
  node,
  edge,
  edgeEnds,
  onExpand,
  onHide,
  onPin,
  onPathFrom,
  onPathTo,
}: {
  node: NodeSelection | null;
  edge: WEdge | null;
  edgeEnds?: [WNode | undefined, WNode | undefined];
  onExpand: (id: string) => void;
  onHide: (id: string) => void;
  onPin: (id: string) => void;
  onPathFrom: (id: string) => void;
  onPathTo: (id: string) => void;
}) {
  if (edge)
    return <EdgeDetails key={edge.id} edge={edge} source={edgeEnds?.[0]} target={edgeEnds?.[1]} />;
  if (!node)
    return (
      <p className="text-sm text-muted-foreground">
        Click an item to see what it is, or a link to see the metadata behind it. Double-click an
        item to expand it.
      </p>
    );
  const n = node.node;
  return (
    <div className="space-y-3 text-sm" data-testid="node-details">
      <div>
        <p className="text-xs text-muted-foreground">{TYPE_NAME[n.type] ?? n.type}</p>
        <p className="font-medium break-words">{n.label}</p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted-foreground">Links in view</dt>
        <dd className="tabular-nums">
          {node.links}
          {node.more ? ` (+${node.more} not loaded)` : ""}
        </dd>
        {node.group ? (
          <>
            <dt className="text-muted-foreground">Group</dt>
            <dd>{node.group.name}</dd>
          </>
        ) : null}
        {node.bridge > 0.05 ? (
          <>
            <dt className="text-muted-foreground">Bridge score</dt>
            <dd className="tabular-nums">{node.bridge.toFixed(2)} (connects groups)</dd>
          </>
        ) : null}
        {n.kind ? (
          <>
            <dt className="text-muted-foreground">Type</dt>
            <dd>{n.kind}</dd>
          </>
        ) : null}
        {n.org ? (
          <>
            <dt className="text-muted-foreground">Organization</dt>
            <dd>{n.org}</dd>
          </>
        ) : null}
        {n.type === "file" ? (
          <>
            <dt className="text-muted-foreground">Created</dt>
            <dd className="tabular-nums">{fmtDate(n.created_at)}</dd>
          </>
        ) : null}
      </dl>
      {n.generic ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Flag className="size-3.5" aria-hidden /> Generic value: sharing it says little about a
          connection.
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" onClick={() => onExpand(n.id)}>
          <Maximize2 className="size-4" aria-hidden /> Expand
        </Button>
        <Button size="sm" variant="outline" asChild>
          <Link href={pageHref(n)}>Open page</Link>
        </Button>
        <Button size="sm" variant="outline" onClick={() => onPathFrom(n.id)}>
          <Route className="size-4" aria-hidden /> Path from
        </Button>
        <Button size="sm" variant="outline" onClick={() => onPathTo(n.id)}>
          <Route className="size-4" aria-hidden /> Path to
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onPin(n.id)} aria-pressed={node.pinned}>
          {node.pinned ? (
            <PinOff className="size-4" aria-hidden />
          ) : (
            <Pin className="size-4" aria-hidden />
          )}
          {node.pinned ? "Unpin" : "Pin"}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onHide(n.id)}>
          <EyeOff className="size-4" aria-hidden /> Hide
        </Button>
      </div>
    </div>
  );
}
