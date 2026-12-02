"use client";

import { FileText, User } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useQuickSearch } from "@/lib/useQuickSearch";

/** A graph item chosen by name: `file:N` or `identity:N` (a person with all their name variants). */
export interface Endpoint {
  key: string;
  label: string;
}

/**
 * Choose a file or a person by typing. Once chosen, the item is shown with a "Change" button. The visible label is
 * the input's <label> (cmdk `label` + data-visible-label), because simulated users missed search boxes that only had
 * a placeholder (#60, #65).
 */
export function EntityPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Endpoint | null;
  onChange: (v: Endpoint | null) => void;
}) {
  const [q, setQ] = useState("");
  const res = useQuickSearch(q, 6);
  const labelId = useId();
  const pick = (v: Endpoint) => {
    setQ("");
    onChange(v);
  };
  if (value)
    return (
      <div role="group" aria-labelledby={labelId} className="space-y-1">
        <span id={labelId} className="block text-sm font-medium">
          {label}
        </span>
        <div className="flex items-center gap-2 rounded-md border px-2 py-1">
          <span className="truncate font-medium">{value.label}</span>
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto h-6 px-2 text-xs"
            onClick={() => onChange(null)}
            aria-label={`Change ${label}`}
          >
            Change
          </Button>
        </div>
      </div>
    );
  const none = res.people.length + res.files.length === 0;
  return (
    <Command shouldFilter={false} label={label} data-visible-label="" className="rounded-md border">
      <CommandInput value={q} onValueChange={setQ} placeholder="e.g. a title or a name" />
      <CommandList className="max-h-48">
        {res.people.length ? (
          <CommandGroup heading="People">
            {res.people.map((p) => (
              <CommandItem
                key={`p${p.id}`}
                value={`p${p.id}`}
                onSelect={() => pick({ key: `identity:${p.id}`, label: p.display_name })}
              >
                <User aria-hidden /> <span className="truncate">{p.display_name}</span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {p.file_count} file{p.file_count === 1 ? "" : "s"}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {res.files.length ? (
          <CommandGroup heading="Files">
            {res.files.map((f) => (
              <CommandItem
                key={`f${f.id}`}
                value={`f${f.id}`}
                onSelect={() => pick({ key: `file:${f.id}`, label: f.title ?? f.file_name })}
              >
                <FileText aria-hidden /> <span className="truncate">{f.title ?? f.file_name}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {none ? (
          <CommandGroup>
            <CommandItem disabled value="__hint">
              {q.trim().length < 2 ? "Type at least two letters." : "No matches."}
            </CommandItem>
          </CommandGroup>
        ) : null}
      </CommandList>
    </Command>
  );
}
