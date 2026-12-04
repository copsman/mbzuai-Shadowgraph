"use client";

import { Network } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AddNodeSearch } from "./AddNodeSearch";
import type { GraphColors } from "./colors";
import { TYPE_NAME } from "./DetailsPanel";
import type { GroupInfo } from "./InsightsPanel";
import type { ColorBy } from "./useGraphView";

/** Shown over the empty canvas: how to start, with a search and a way to the path finder. */
export function GraphEmptyState({
  onAdd,
  onFindPath,
}: {
  onAdd: (key: string) => void;
  onFindPath: () => void;
}) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
      <Network className="size-10 text-muted-foreground" aria-hidden />
      <p className="font-medium">Start from a file or a person</p>
      <p className="max-w-sm text-sm text-muted-foreground">
        Add something you are investigating, then expand items to see who and what they connect to.
        Every link shows the metadata behind it.
      </p>
      <AddNodeSearch onAdd={onAdd} label="Find a file or person" />
      <Button size="sm" variant="link" onClick={onFindPath}>
        Or find how two items are connected
      </Button>
    </div>
  );
}

/** Legend in the corner of the canvas: item types (or the largest groups) and the strong link style. */
export function GraphLegend({
  colorBy,
  colors,
  groups,
}: {
  colorBy: ColorBy;
  colors: GraphColors;
  groups: GroupInfo[];
}) {
  return (
    <ul
      className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap gap-2 rounded-md bg-card/90 px-2 py-1 text-xs"
      aria-label="Legend"
    >
      {colorBy === "type"
        ? (["file", "person", "software", "device"] as const).map((t) => (
            <li key={t} className="flex items-center gap-1">
              <span
                className="size-2.5 rounded-full"
                style={{ background: colors[t] }}
                aria-hidden
              />
              {TYPE_NAME[t]}
            </li>
          ))
        : groups.slice(0, 6).map((g) => (
            <li key={g.id} className="flex max-w-[12rem] items-center gap-1">
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: g.color }}
                aria-hidden
              />
              <span className="truncate">{g.name}</span>
            </li>
          ))}
      <li className="flex items-center gap-1">
        <span className="h-0.5 w-4" style={{ background: colors.strong }} aria-hidden /> duplicate /
        same session
      </li>
    </ul>
  );
}
