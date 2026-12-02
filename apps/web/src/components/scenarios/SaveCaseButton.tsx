"use client";

import Link from "next/link";
import { Save } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface CasePayload {
  scenario: "leak" | "author" | "footprint" | "tampering";
  title: string;
  inputs: Record<string, unknown>;
  results: Record<string, unknown>;
  summary?: string | null;
}

/** Save the current result as a case (title + notes), then link to its printable report (US-24). */
export function SaveCaseButton({ payload }: { payload: CasePayload }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(payload.title);
  const [notes, setNotes] = useState("");
  const [saved, setSaved] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setError(null);
    const r = await fetch("/api/cases", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...payload,
        title: title.trim() || payload.title,
        notes: notes.trim() || null,
      }),
    });
    setBusy(false);
    if (!r.ok) return setError("The case could not be saved. Try again.");
    setSaved(((await r.json()) as { id: number }).id);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setSaved(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">
          <Save className="size-4" aria-hidden /> Save case
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save this investigation</DialogTitle>
          <DialogDescription>
            The inputs, the ranked leads with their evidence and the summary are stored as they are
            now.
          </DialogDescription>
        </DialogHeader>
        {saved ? (
          <div className="space-y-3 text-sm" role="status">
            <p>Case #{saved} saved.</p>
            <div className="flex gap-2">
              <Button asChild>
                <Link href={`/cases/${saved}`}>Open case</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href={`/cases/${saved}/report`}>Printable report</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="case-title">Title</Label>
              <Input
                id="case-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="case-notes">Notes (optional)</Label>
              <textarea
                id="case-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={4}
                maxLength={4000}
                className="rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
              />
            </div>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button onClick={save} disabled={busy}>
                {busy ? "Saving…" : "Save case"}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
