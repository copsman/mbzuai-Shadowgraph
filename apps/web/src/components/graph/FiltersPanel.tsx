"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { NODE_TYPES, RULES, type Filters } from "@/lib/graph/analysis";
import { linkLabel } from "@/lib/labels";

const TYPE_LABEL: Record<string, string> = {
  file: "Files",
  person: "People",
  software: "Software",
  device: "Cameras",
};

function Toggle({
  id,
  label,
  checked,
  count,
  onChange,
  swatch,
}: {
  id: string;
  label: string;
  checked: boolean;
  count?: number;
  onChange: (v: boolean) => void;
  swatch?: string;
}) {
  return (
    <div className="flex items-center gap-2 py-0.5">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      <Label htmlFor={id} className="flex flex-1 items-center gap-1.5 text-sm font-normal">
        {swatch ? (
          <span className="size-2.5 rounded-full" style={{ background: swatch }} aria-hidden />
        ) : null}
        {label}
      </Label>
      {count !== undefined ? (
        <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
      ) : null}
    </div>
  );
}

/** Which links and items are shown: link types, node types, generic values and a timeline window on file dates. */
export function FiltersPanel({
  filters,
  onChange,
  ruleCounts,
  typeCounts,
  range,
}: {
  filters: Filters;
  onChange: (f: Filters) => void;
  ruleCounts: Record<string, number>;
  typeCounts: Record<string, number>;
  range: [number, number] | null;
}) {
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });
  const toggleIn = (s: Set<string>, v: string, on: boolean) => {
    const n = new Set(s);
    if (on) n.add(v);
    else n.delete(v);
    return n;
  };
  const years = filters.years ?? range;
  return (
    <div className="space-y-5 text-sm">
      <fieldset>
        <legend className="mb-1.5 text-xs font-semibold text-muted-foreground uppercase">
          Show
        </legend>
        {NODE_TYPES.map((t) => (
          <Toggle
            key={t}
            id={`type-${t}`}
            label={TYPE_LABEL[t]!}
            swatch={`var(--node-${t})`}
            checked={filters.types.has(t)}
            count={typeCounts[t] ?? 0}
            onChange={(v) => set({ types: toggleIn(filters.types, t, v) })}
          />
        ))}
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-xs font-semibold text-muted-foreground uppercase">
          Link types
        </legend>
        {RULES.map((r) => (
          <Toggle
            key={r}
            id={`rule-${r}`}
            label={linkLabel(r)}
            checked={filters.rules.has(r)}
            count={ruleCounts[r] ?? 0}
            onChange={(v) => set({ rules: toggleIn(filters.rules, r, v) })}
          />
        ))}
        <div className="mt-2 border-t pt-2">
          <Toggle
            id="show-generic"
            label="Generic values"
            checked={filters.showGeneric}
            onChange={(v) => set({ showGeneric: v })}
          />
          <p className="pl-6 text-xs text-muted-foreground">
            e.g. “Administrator”, very common software
          </p>
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-xs font-semibold text-muted-foreground uppercase">
          Timeline (file created)
        </legend>
        {range && years ? (
          <div className="space-y-2">
            <p className="text-xs tabular-nums" aria-live="polite">
              {years[0]} – {years[1]}
            </p>
            <Label htmlFor="year-from" className="text-xs font-normal">
              From
            </Label>
            <input
              id="year-from"
              type="range"
              min={range[0]}
              max={range[1]}
              value={years[0]}
              onChange={(e) =>
                set({ years: [Math.min(Number(e.target.value), years[1]), years[1]] })
              }
              className="w-full accent-[var(--primary)]"
            />
            <Label htmlFor="year-to" className="text-xs font-normal">
              To
            </Label>
            <input
              id="year-to"
              type="range"
              min={range[0]}
              max={range[1]}
              value={years[1]}
              onChange={(e) =>
                set({ years: [years[0], Math.max(Number(e.target.value), years[0])] })
              }
              className="w-full accent-[var(--primary)]"
            />
            <Toggle
              id="undated"
              label="Include undated files"
              checked={filters.includeUndated}
              onChange={(v) => set({ includeUndated: v })}
            />
            {filters.years ? (
              <button
                type="button"
                className="text-xs text-primary underline"
                onClick={() => set({ years: null })}
              >
                Reset timeline
              </button>
            ) : null}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">No dated files in view.</p>
        )}
      </fieldset>
      {filters.hidden.size ? (
        <button
          type="button"
          className="text-xs text-primary underline"
          onClick={() => set({ hidden: new Set() })}
        >
          Show {filters.hidden.size} hidden item{filters.hidden.size === 1 ? "" : "s"}
        </button>
      ) : null}
    </div>
  );
}
