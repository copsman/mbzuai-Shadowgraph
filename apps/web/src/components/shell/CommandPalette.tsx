"use client";

import { FileText, Monitor, Moon, MessageSquareText, Search, Sun, User } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { OPEN_PALETTE_EVENT, filterNav, isPaletteShortcut } from "./palette";

interface QuickResult {
  files: { id: number; file_name: string; title: string | null; file_type: string | null }[];
  people: { id: number; display_name: string; file_count: number }[];
}
const EMPTY: QuickResult = { files: [], people: [] };

/** ⌘K / Ctrl+K: jump to any page, file or person, run a search or a question, switch theme. */
export function CommandPalette() {
  const router = useRouter();
  const { setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<QuickResult>(EMPTY);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isPaletteShortcut(e)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults(EMPTY);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (r.ok) setResults((await r.json()) as QuickResult);
      } catch {
        /* aborted or offline: keep previous results */
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  const go = (href: string) => {
    setOpen(false);
    setQuery("");
    router.push(href);
  };
  const q = query.trim();
  const pages = filterNav(q);

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="Jump to"
      description="Search pages, files and people, or run a question"
      shouldFilter={false}
    >
      <CommandInput
        placeholder="Type a page, file title or person…"
        value={query}
        onValueChange={setQuery}
        aria-label="Command palette search"
      />
      <CommandList>
        <CommandEmpty>{loading ? "Searching…" : "No matches."}</CommandEmpty>
        {q.length >= 2 && (
          <CommandGroup heading="Actions">
            <CommandItem
              value={`search ${q}`}
              onSelect={() => go(`/search?q=${encodeURIComponent(q)}`)}
            >
              <Search aria-hidden />
              Search files for “{q}”
            </CommandItem>
            {q.length >= 3 && (
              <CommandItem
                value={`ask ${q}`}
                onSelect={() => go(`/ask?q=${encodeURIComponent(q)}`)}
              >
                <MessageSquareText aria-hidden />
                Ask: “{q}”
              </CommandItem>
            )}
          </CommandGroup>
        )}
        {results.files.length > 0 && (
          <CommandGroup heading="Files">
            {results.files.map((f) => (
              <CommandItem
                key={`f${f.id}`}
                value={`file ${f.id} ${f.title ?? ""} ${f.file_name}`}
                onSelect={() => go(`/files/${f.id}`)}
              >
                <FileText aria-hidden />
                <span className="truncate">{f.title ?? f.file_name}</span>
                <span className="ml-auto text-xs text-muted-foreground">{f.file_type}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {results.people.length > 0 && (
          <CommandGroup heading="People">
            {results.people.map((p) => (
              <CommandItem
                key={`p${p.id}`}
                value={`person ${p.id} ${p.display_name}`}
                onSelect={() => go(`/people/${p.id}`)}
              >
                <User aria-hidden />
                <span className="truncate">{p.display_name}</span>
                <span className="ml-auto text-xs text-muted-foreground">{p.file_count} files</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {pages.length > 0 && (
          <CommandGroup heading="Pages">
            {pages.map((item) => (
              <CommandItem
                key={item.href}
                value={`page ${item.label}`}
                onSelect={() => go(item.href)}
              >
                <item.icon aria-hidden />
                <span>{item.label}</span>
                <span className="ml-auto hidden truncate text-xs text-muted-foreground sm:block">
                  {item.description}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandSeparator />
        <CommandGroup heading="Theme">
          {[
            { v: "light", label: "Light theme", Icon: Sun },
            { v: "dark", label: "Dark theme", Icon: Moon },
            { v: "system", label: "System theme", Icon: Monitor },
          ]
            .filter(
              (t) =>
                !q ||
                t.label.toLowerCase().includes(q.toLowerCase()) ||
                "theme".includes(q.toLowerCase()),
            )
            .map(({ v, label, Icon }) => (
              <CommandItem
                key={v}
                value={`theme ${v}`}
                onSelect={() => {
                  setTheme(v);
                  setOpen(false);
                }}
              >
                <Icon aria-hidden />
                {label}
              </CommandItem>
            ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
