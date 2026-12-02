"use client";

import { AlertTriangle, Copy, Database, Loader2, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface AskResponse {
  outcome: "answered" | "refused" | "blocked" | "error";
  blocked_layer: string | null;
  reason: string | null;
  sql: string | null;
  executed_sql: string | null;
  rows: Record<string, unknown>[];
  row_count: number;
  summary: string | null;
  summary_grounded: boolean | null;
  attempts: number;
  latency_ms: number;
  error?: string;
}

const EXAMPLES = [
  "How many PDF files were created in 2004?",
  "Which files did people named Peterson write?",
  "Which software was used most often to make PowerPoint files?",
  "Show files that are exact duplicates of another file.",
  "Which files have a modification date before their creation date?",
];

const LAYER: Record<string, string> = {
  screen:
    "the question screen (Jev) — it asks to change data, is off-topic or tries to override instructions",
  model: "the SQL model, which declined",
  validator: "the SQL validator — the query used something outside the allowed read-only views",
  database: "the database — the read-only role refused the statement",
};

const LINK_COLUMNS = new Set(["file_id", "file_a", "file_b"]);

export function cellText(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "object") return JSON.stringify(v).slice(0, 80);
  return String(v);
}

/** Plain-English questions → read-only SQL. The query and the records are always shown (US-8, US-9). */
export function AskPanel({ initialQuestion = "" }: { initialQuestion?: string }) {
  const [q, setQ] = useState(initialQuestion);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<AskResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const asked = useRef(false);

  async function submit(question: string) {
    setBusy(true);
    setErr(null);
    setRes(null);
    try {
      const r = await fetch("/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const body = (await r.json()) as AskResponse;
      if (!r.ok) setErr(body.error ?? "Request failed");
      else setRes(body);
    } catch {
      setErr("The question could not be sent. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    // a question handed over from the command palette (/ask?q=…) runs once
    if (initialQuestion.trim().length >= 3 && !asked.current) {
      asked.current = true;
      void submit(initialQuestion);
    }
  }, [initialQuestion]);

  const cols = res?.rows[0] ? Object.keys(res.rows[0]) : [];
  return (
    <div className="flex flex-col gap-4">
      <Card className="py-4">
        <CardContent className="space-y-3 px-4">
          {/* a visible label, not only a placeholder (simulated users, round 4) */}
          <Label htmlFor="ask-question">Your question in plain English</Label>
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(q);
            }}
          >
            <Input
              id="ask-question"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="e.g. Which files did people named Peterson write?"
              maxLength={500}
              className="h-10"
            />
            <Button type="submit" disabled={busy || q.trim().length < 3} className="h-10">
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Sparkles className="size-4" aria-hidden />
              )}
              {busy ? "Working…" : "Ask"}
            </Button>
          </form>
          <div className="flex flex-wrap gap-1.5" aria-label="Example questions">
            {EXAMPLES.map((e) => (
              <Button
                key={e}
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 text-xs font-normal"
                disabled={busy}
                onClick={() => {
                  setQ(e);
                  void submit(e);
                }}
              >
                {e}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      <div aria-live="polite" className="contents">
        {err ? (
          <p
            role="alert"
            className="flex items-center gap-2 rounded-md bg-warning px-3 py-2 text-sm text-warning-foreground"
          >
            <AlertTriangle className="size-4" aria-hidden /> {err}
          </p>
        ) : null}
        {res ? (
          res.outcome === "answered" ? (
            <Card className="gap-3 py-4" data-testid="ask-result">
              <CardHeader className="px-4">
                <CardTitle className="text-base leading-snug">{res.summary}</CardTitle>
                <CardDescription className="flex flex-wrap items-center gap-2 text-xs">
                  <span>
                    {res.row_count} record{res.row_count === 1 ? "" : "s"} · {res.latency_ms} ms
                    {res.attempts > 1 ? " · query repaired once" : ""}
                  </span>
                  <Badge variant="outline">
                    <ShieldCheck className="size-3" aria-hidden /> read-only
                  </Badge>
                  {res.summary_grounded === false ? (
                    <Badge
                      variant="secondary"
                      title="The generated sentence mentioned facts not in the rows, so it was replaced."
                    >
                      summary replaced
                    </Badge>
                  ) : (
                    <Badge
                      variant="secondary"
                      title="Every number and name in the sentence appears in the returned rows."
                    >
                      checked against the rows
                    </Badge>
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 px-4">
                <details open className="rounded-md border bg-muted/40">
                  <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-xs font-medium">
                    <Database className="size-3.5" aria-hidden /> SQL that produced this answer
                  </summary>
                  <div className="relative">
                    <pre
                      data-testid="sql"
                      className="overflow-x-auto px-3 pb-3 font-mono text-xs leading-relaxed whitespace-pre-wrap"
                    >
                      {res.executed_sql}
                    </pre>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="absolute top-0 right-1 size-7"
                      aria-label="Copy SQL"
                      onClick={async () => {
                        await navigator.clipboard?.writeText(res.executed_sql ?? "");
                        toast.success("SQL copied");
                      }}
                    >
                      <Copy className="size-3.5" />
                    </Button>
                  </div>
                </details>
                {cols.length ? (
                  <div className="rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          {cols.map((c) => (
                            <TableHead key={c}>{c}</TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {res.rows.slice(0, 100).map((r, i) => (
                          <TableRow key={i}>
                            {cols.map((c) => (
                              <TableCell key={c} className="max-w-[260px] truncate text-xs">
                                {LINK_COLUMNS.has(c) && r[c] !== null ? (
                                  <a
                                    className="text-primary hover:underline"
                                    href={`/files/${String(r[c])}`}
                                  >
                                    {String(r[c])}
                                  </a>
                                ) : (
                                  cellText(r[c])
                                )}
                              </TableCell>
                            ))}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : (
            <Card className="py-4" data-testid="ask-blocked">
              <CardContent className="flex items-start gap-3 px-4 text-sm">
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                <p>
                  <Badge variant="destructive" className="mr-1">
                    {res.outcome}
                  </Badge>
                  Stopped by {LAYER[res.blocked_layer ?? ""] ?? "an error"}
                  {res.reason ? ` (${res.reason})` : ""}.
                </p>
              </CardContent>
            </Card>
          )
        ) : null}
      </div>
    </div>
  );
}
