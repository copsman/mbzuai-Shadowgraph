"use client";

import { Expand } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { WNode } from "@/lib/graph/analysis";
import type { GraphColors } from "./colors";

/** At most this many items are listed (best connected first). */
export const LIST_LIMIT = 300;

/**
 * The List tab: the items in view as buttons, with their number of links and an expand action. It is the
 * keyboard and screen-reader alternative to the canvas.
 */
export function ItemList({
  ids,
  nodes,
  degree,
  colors,
  onSelect,
  onExpand,
}: {
  /** Visible item ids, best connected first. */
  ids: string[];
  nodes: Map<string, WNode>;
  degree: Record<string, number>;
  colors: GraphColors;
  onSelect: (id: string) => void;
  onExpand: (id: string) => void;
}) {
  return (
    <ul className="max-h-[60dvh] space-y-0.5 overflow-auto text-sm" aria-label="Items in view">
      {ids.length === 0 ? <li className="text-muted-foreground">Nothing in view.</li> : null}
      {ids.slice(0, LIST_LIMIT).map((id) => {
        const n = nodes.get(id)!;
        return (
          <li key={id} className="flex items-center gap-2">
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ background: colors[n.type as keyof GraphColors] }}
              aria-hidden
            />
            <button
              type="button"
              className="flex-1 truncate text-left hover:underline"
              onClick={() => onSelect(id)}
            >
              {n.label}
            </button>
            <span className="text-xs text-muted-foreground tabular-nums">{degree[id] ?? 0}</span>
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-1.5"
              aria-label={`Expand ${n.label}`}
              onClick={() => onExpand(id)}
            >
              <Expand className="size-3.5" />
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
