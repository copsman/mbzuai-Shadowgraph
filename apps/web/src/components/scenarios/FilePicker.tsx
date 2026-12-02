"use client";

import { FileText, FileUp, PencilLine, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { readDroppedFile } from "@/lib/readDroppedFile";
import { cn } from "@/lib/utils";
import type { DroppedMeta } from "@sg/core/scenarios/fileMeta";

export type Picked =
  | { kind: "collection"; file_id: number; label: string }
  | { kind: "dropped"; meta: DroppedMeta }
  | { kind: "described" };

/**
 * Choose the document under investigation: a file in the collection, a file dropped from disk (read locally) or,
 * with `describe`, no file at all (the operator types what they know in the next step).
 */
export function FilePicker({
  onPick,
  dropHint,
  describe,
}: {
  onPick: (p: Picked) => void;
  dropHint?: string;
  /** offer "Describe it": the text says what the operator will fill in */
  describe?: string;
}) {
  const [q, setQ] = useState("");
  const [files, setFiles] = useState<
    { id: number; file_name: string; title: string | null; file_type: string | null }[]
  >([]);
  const [drag, setDrag] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (q.trim().length < 2) return setFiles([]);
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q.trim())}&limit=10`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => j && setFiles(j.files))
        .catch(() => {});
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);
  const read = async (f: File | undefined) => {
    if (!f) return;
    setReading(true);
    setError(null);
    try {
      onPick({ kind: "dropped", meta: await readDroppedFile(f) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The file could not be read.");
    } finally {
      setReading(false);
    }
  };
  return (
    <Tabs defaultValue="collection">
      <TabsList>
        <TabsTrigger value="collection">Find in the collection</TabsTrigger>
        <TabsTrigger value="drop">Drop a file</TabsTrigger>
        {describe ? <TabsTrigger value="describe">Describe it</TabsTrigger> : null}
      </TabsList>
      <TabsContent value="collection" className="mt-3">
        {/* cmdk renders `label` as the input's <label>, visually hidden; data-visible-label shows it, because
            simulated users could not find this box with only a placeholder (#60). */}
        <Command
          shouldFilter={false}
          label="Search the collection by title or file name"
          data-visible-label=""
          className="rounded-lg border"
        >
          <CommandInput
            value={q}
            onValueChange={setQ}
            placeholder="e.g. budget 2004 or 000727.ppt"
          />
          <CommandList className="max-h-64">
            <CommandGroup heading="Matches">
              {files.map((f) => (
                <CommandItem
                  key={f.id}
                  value={String(f.id)}
                  onSelect={() =>
                    onPick({ kind: "collection", file_id: f.id, label: f.title ?? f.file_name })
                  }
                >
                  <FileText aria-hidden />{" "}
                  <span className="truncate">{f.title ?? f.file_name}</span>
                  <span className="ml-auto text-xs text-muted-foreground">{f.file_name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
            {files.length ? null : (
              <CommandGroup>
                <CommandItem disabled value="__hint">
                  {q.trim().length < 2 ? "Type at least two letters." : "No matching files."}
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </TabsContent>
      <TabsContent value="drop" className="mt-3">
        <label
          htmlFor="drop-input"
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            void read(e.dataTransfer.files[0]);
          }}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors",
            drag ? "border-primary bg-accent/40" : "hover:bg-muted/50",
          )}
        >
          <FileUp className="size-8 text-muted-foreground" aria-hidden />
          <span className="font-medium">
            {reading ? "Reading the file…" : "Drop the file here, or click to choose it"}
          </span>
          <span className="max-w-md text-xs text-muted-foreground">
            {dropHint ??
              "PDF, Word, Excel, PowerPoint (2007+) and JPEG/TIFF metadata is read; any file gives its content hash."}
          </span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5" aria-hidden /> Read in your browser — the file is
            never uploaded.
          </span>
        </label>
        <input
          id="drop-input"
          ref={input}
          type="file"
          className="sr-only"
          onChange={(e) => void read(e.target.files?.[0])}
          data-testid="drop-input"
        />
        {error ? (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </TabsContent>
      {describe ? (
        <TabsContent value="describe" className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground">{describe}</p>
          <Button variant="outline" onClick={() => onPick({ kind: "described" })}>
            <PencilLine className="size-4" aria-hidden /> Describe the leaked copy
          </Button>
        </TabsContent>
      ) : null}
    </Tabs>
  );
}
