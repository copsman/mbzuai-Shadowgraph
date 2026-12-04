"use client";

import { Download, Expand, Focus, Loader2, Shuffle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { AddNodeSearch } from "./AddNodeSearch";
import type { ColorBy, SizeBy } from "./useGraphView";

/** A labelled group of buttons of which exactly one is pressed. */
export function Toggle2<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-center rounded-md border p-0.5 text-xs"
    >
      <span className="px-1.5 text-muted-foreground">{label}</span>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "rounded px-1.5 py-0.5 text-muted-foreground",
            value === v && "bg-muted text-foreground",
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export interface GraphToolbarProps {
  /** Nothing is in the workspace yet. */
  empty: boolean;
  busy: boolean;
  /** An item is selected, so it can be expanded. */
  canExpand: boolean;
  onAdd: (key: string) => void;
  onExpand: () => void;
  onFit: () => void;
  onRelayout: () => void;
  colorBy: ColorBy;
  onColorBy: (v: ColorBy) => void;
  sizeBy: SizeBy;
  onSizeBy: (v: SizeBy) => void;
  onExportPng: () => void;
  onExportJson: () => void;
  onClear: () => void;
  /** Items and links that pass the filters. */
  shown: { items: number; links: number };
}

/** Graph tools above the canvas: add, expand, camera and layout, colour and size, export, clear. */
export function GraphToolbar(p: GraphToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Graph tools">
      <AddNodeSearch onAdd={p.onAdd} label={p.empty ? "Start with a file or person" : "Add"} />
      <Button size="sm" variant="outline" disabled={!p.canExpand || p.busy} onClick={p.onExpand}>
        <Expand className="size-4" aria-hidden /> Expand
      </Button>
      <Button size="sm" variant="ghost" onClick={p.onFit} aria-label="Fit to view">
        <Focus className="size-4" aria-hidden />
      </Button>
      <Button size="sm" variant="ghost" aria-label="Re-run layout" onClick={p.onRelayout}>
        <Shuffle className="size-4" aria-hidden />
      </Button>
      <Toggle2
        label="Colour"
        value={p.colorBy}
        options={[
          ["type", "Type"],
          ["group", "Group"],
        ]}
        onChange={p.onColorBy}
      />
      <Toggle2
        label="Size"
        value={p.sizeBy}
        options={[
          ["links", "Links"],
          ["bridge", "Bridges"],
        ]}
        onChange={p.onSizeBy}
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="ghost" disabled={p.empty} aria-label="Export">
            <Download className="size-4" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => p.onExportPng()}>Image (PNG)</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => p.onExportJson()}>Data (JSON)</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        size="sm"
        variant="ghost"
        disabled={p.empty}
        aria-label="Clear the workspace"
        onClick={p.onClear}
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
      <span
        className="ml-auto text-xs text-muted-foreground tabular-nums"
        aria-live="polite"
        data-testid="graph-stats"
      >
        {p.busy ? <Loader2 className="mr-1 inline size-3.5 animate-spin" aria-hidden /> : null}
        {p.shown.items} items · {p.shown.links} links shown
      </span>
    </div>
  );
}
