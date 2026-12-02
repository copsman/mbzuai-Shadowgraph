"use client";

import { FileText, Plus, User } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useQuickSearch } from "@/lib/useQuickSearch";

/** Find a file or person and add it (with its neighbourhood) to the workspace. */
export function AddNodeSearch({
  onAdd,
  label = "Add",
}: {
  onAdd: (key: string) => void;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const res = useQuickSearch(q);
  const pick = (key: string) => {
    setOpen(false);
    setQ("");
    onAdd(key);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline">
          <Plus className="size-4" aria-hidden /> {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        {/* a visible label, not only a placeholder (#65) */}
        <Command shouldFilter={false} label="Find a file or person to add" data-visible-label="">
          <CommandInput value={q} onValueChange={setQ} placeholder="e.g. a title or a name" />
          <CommandList>
            {res.people.length ? (
              <CommandGroup heading="People">
                {res.people.map((p) => (
                  <CommandItem
                    key={`p${p.id}`}
                    value={`p${p.id}`}
                    onSelect={() => pick(`identity:${p.id}`)}
                  >
                    <User aria-hidden /> <span className="truncate">{p.display_name}</span>
                    <span className="ml-auto text-xs text-muted-foreground">{p.file_count}</span>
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
                    onSelect={() => pick(`file:${f.id}`)}
                  >
                    <FileText aria-hidden />{" "}
                    <span className="truncate">{f.title ?? f.file_name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {res.people.length + res.files.length === 0 ? (
              <CommandGroup>
                <CommandItem disabled value="__hint">
                  {q.trim().length < 2 ? "Type at least two letters." : "No matches."}
                </CommandItem>
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
