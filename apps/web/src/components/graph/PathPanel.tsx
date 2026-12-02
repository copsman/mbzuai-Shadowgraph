"use client";

import { ArrowRight, Loader2, Route, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import type { WNode } from "@/lib/graph/analysis";
import { linkLabel } from "@/lib/labels";
import type { PathResponse } from "./useGraphData";

/** "How are A and B connected?" — pick two items, find the shortest evidence paths, show them on the graph. */
export function PathPanel({
  from,
  to,
  hops,
  onHops,
  onClear,
  onFind,
  busy,
  result,
  active,
  onShow,
  onSelect,
}: {
  from: WNode | null;
  to: WNode | null;
  hops: number;
  onHops: (n: number) => void;
  onClear: () => void;
  onFind: () => void;
  busy: boolean;
  result: PathResponse | null;
  active: number | null;
  onShow: (i: number) => void;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="space-y-3 text-sm" data-testid="path-panel">
      <p className="text-xs text-muted-foreground">
        Select an item and choose “Path from” / “Path to”, or use the buttons on two items.
      </p>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1">
        <dt className="text-xs text-muted-foreground">From</dt>
        <dd className="truncate font-medium">{from?.label ?? "—"}</dd>
        <dt className="text-xs text-muted-foreground">To</dt>
        <dd className="truncate font-medium">{to?.label ?? "—"}</dd>
      </dl>
      <div className="flex items-end gap-2">
        <div className="w-28">
          <label htmlFor="path-hops" className="text-xs text-muted-foreground">
            Up to
          </label>
          <NativeSelect
            id="path-hops"
            value={hops}
            onChange={(e) => onHops(Number(e.target.value))}
            className="h-8"
          >
            {[2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n} hops
              </option>
            ))}
          </NativeSelect>
        </div>
        <Button size="sm" onClick={onFind} disabled={!from || !to || busy}>
          {busy ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <Route className="size-4" aria-hidden />
          )}
          Find path
        </Button>
        {from || to ? (
          <Button size="sm" variant="ghost" onClick={onClear} aria-label="Clear path">
            <X className="size-4" />
          </Button>
        ) : null}
      </div>
      {result ? (
        result.paths.length === 0 ? (
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {result.truncated
              ? "Stopped: the search grew too large. Try fewer hops or less common items."
              : `No connection within ${hops} hops (generic values excluded).`}
          </p>
        ) : (
          <ol className="space-y-2" aria-live="polite">
            {result.paths.map((p, i) => (
              <li
                key={i}
                className={`rounded-md border p-2 ${active === i ? "border-primary" : ""}`}
              >
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-medium">
                    Path {i + 1} · {p.edges.length} hop{p.edges.length === 1 ? "" : "s"}
                  </span>
                  <Button
                    size="sm"
                    variant={active === i ? "default" : "outline"}
                    className="h-6 px-2 text-xs"
                    onClick={() => onShow(i)}
                  >
                    Show on graph
                  </Button>
                </div>
                <ol className="flex flex-wrap items-center gap-1 text-xs">
                  {p.nodes.map((n, j) => (
                    <li key={`${n.id}-${j}`} className="flex items-center gap-1">
                      {j > 0 ? (
                        <>
                          <ArrowRight className="size-3 text-muted-foreground" aria-hidden />
                          <Badge variant="outline" className="h-5 px-1 text-[10px]">
                            {linkLabel(p.edges[j - 1]?.rule ?? "")}
                          </Badge>
                          <ArrowRight className="size-3 text-muted-foreground" aria-hidden />
                        </>
                      ) : null}
                      <button
                        type="button"
                        className="max-w-[9rem] truncate rounded bg-muted px-1.5 py-0.5 hover:underline"
                        onClick={() => onSelect(n.id)}
                      >
                        {n.label}
                      </button>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ol>
        )
      ) : null}
    </div>
  );
}
