"use client";

import { FileText, Plus, User } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

interface QuickResult {
  files: { id: number; file_name: string; title: string | null }[];
  people: { id: number; display_name: string; file_count: number }[];
}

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
  const [res, setRes] = useState<QuickResult>({ files: [], people: [] });
  useEffect(() => {
    if (q.trim().length < 2) return setRes({ files: [], people: [] });
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q.trim())}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => j && setRes(j as QuickResult))
        .catch(() => {});
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);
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
        <Command shouldFilter={false}>
          <CommandInput
            value={q}
            onValueChange={setQ}
            placeholder="File title or person…"
            aria-label="Find a file or person to add"
          />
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
