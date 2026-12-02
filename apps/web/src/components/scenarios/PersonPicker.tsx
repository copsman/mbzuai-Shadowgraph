"use client";

import { User } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

/** Choose a person; navigates to `${basePath}?identity=<id>`. */
export function PersonPicker({ basePath }: { basePath: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<{ id: number; display_name: string; file_count: number }[]>(
    [],
  );
  useEffect(() => {
    if (q.trim().length < 2) return setPeople([]);
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q.trim())}&limit=10`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => j && setPeople(j.people))
        .catch(() => {});
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);
  return (
    <Command
      shouldFilter={false}
      label="Search people by name or login"
      data-visible-label=""
      className="rounded-lg border"
    >
      <CommandInput value={q} onValueChange={setQ} placeholder="e.g. Nash or jsmith" />
      <CommandList className="max-h-64">
        <CommandGroup heading="People">
          {people.map((p) => (
            <CommandItem
              key={p.id}
              value={String(p.id)}
              onSelect={() => router.push(`${basePath}?identity=${p.id}`)}
            >
              <User aria-hidden /> <span className="truncate">{p.display_name}</span>
              <span className="ml-auto text-xs text-muted-foreground">{p.file_count} files</span>
            </CommandItem>
          ))}
        </CommandGroup>
        {people.length ? null : (
          <CommandGroup>
            <CommandItem disabled value="__hint">
              {q.trim().length < 2 ? "Type at least two letters." : "Nobody matches."}
            </CommandItem>
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  );
}
