"use client";

import Link from "next/link";
import { Check, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { noun } from "@/lib/labels";

export interface QueueItem {
  a: { id: number; name: string; norm: string; file_count: number; identity: number | null };
  b: { id: number; name: string; norm: string; file_count: number; identity: number | null };
  p_same: number | null;
}

/** Accept or reject uncertain merges; verdicts are stored and applied on the next identity run (US-19). */
export function ReviewQueue({ items }: { items: QueueItem[] }) {
  const [done, setDone] = useState<Record<string, "same" | "different">>({});
  const [busy, setBusy] = useState<string | null>(null);
  const decide = async (it: QueueItem, verdict: "same" | "different") => {
    const k = `${it.a.norm}|${it.b.norm}`;
    setBusy(k);
    const r = await fetch("/api/identity-feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ a: it.a.norm, b: it.b.norm, verdict }),
    });
    setBusy(null);
    if (!r.ok) return toast.error("Could not save the decision. Try again.");
    setDone((d) => ({ ...d, [k]: verdict }));
    toast.success(verdict === "same" ? "Marked as the same person" : "Marked as different people");
  };
  const person = (p: QueueItem["a"]) => (
    <span className="min-w-0">
      {p.identity ? (
        <Link href={`/people/${p.identity}`} className="font-medium hover:underline">
          {p.name}
        </Link>
      ) : (
        <span className="font-medium">{p.name}</span>
      )}
      <span className="block text-xs text-muted-foreground">
        {p.file_count} {noun(Number(p.file_count), "file")}
      </span>
    </span>
  );
  return (
    <ul className="space-y-2" aria-label="Pairs to review">
      {items.map((it) => {
        const k = `${it.a.norm}|${it.b.norm}`;
        const verdict = done[k];
        return (
          <li key={k}>
            <Card className="py-3">
              <CardContent className="flex flex-col gap-3 px-4 sm:flex-row sm:items-center">
                <div className="grid flex-1 grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm">
                  {person(it.a)}
                  <span className="text-xs text-muted-foreground">vs</span>
                  {person(it.b)}
                </div>
                <span className="text-xs text-muted-foreground tabular-nums">
                  same-person probability {Number(it.p_same ?? 0).toFixed(2)}
                </span>
                {verdict ? (
                  <Badge variant={verdict === "same" ? "default" : "secondary"}>
                    {verdict === "same" ? "same person" : "different people"}
                  </Badge>
                ) : (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={() => decide(it, "same")}
                      disabled={busy === k}
                      aria-label={`${it.a.name} and ${it.b.name} are the same person`}
                    >
                      <Check className="size-4" aria-hidden /> Same
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => decide(it, "different")}
                      disabled={busy === k}
                      aria-label={`${it.a.name} and ${it.b.name} are different people`}
                    >
                      <X className="size-4" aria-hidden /> Different
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
