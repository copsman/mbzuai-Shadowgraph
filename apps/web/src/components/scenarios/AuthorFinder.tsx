"use client";

import Link from "next/link";
import { ArrowLeft, Loader2, Network, UserSearch } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FilePicker, type Picked } from "./FilePicker";
import { LeadList } from "./LeadList";
import { MetaFields, emptyMeta, toIsoDate, type EditableMeta } from "./MetaFields";
import { useFileClues } from "./useFileClues";
import { SaveCaseButton } from "./SaveCaseButton";
import { SummaryCard } from "./SummaryCard";

interface AuthorResponse {
  target: Record<string, unknown>;
  recorded_author: string | null;
  candidates: number;
  leads: {
    item: { identity_id: number; name: string };
    score: number;
    evidence: { kind: string; text: string; weight: number }[];
  }[];
  summary: { summary: string; source: string };
  graph: string[];
}

// the author search compares these clues; the file's author and editor are what it looks for, so they are not asked
const AUTHOR_CLUES: (keyof EditableMeta)[] = ["title", "company", "software", "created_at"];

/** Who wrote this document? (US-21) */
export function AuthorFinder({ initial = null }: { initial?: Picked | null }) {
  const [picked, setPicked] = useState<Picked | null>(initial);
  const own = useFileClues(picked);
  const [meta, setMeta] = useState<EditableMeta>(emptyMeta);
  const [res, setRes] = useState<AuthorResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = (p: Picked) => {
    setPicked(p);
    setRes(null);
    const m = p.kind === "dropped" ? p.meta : null;
    setMeta({
      ...emptyMeta(),
      title: m?.title ?? "",
      company: m?.company ?? "",
      software: m?.software ?? "",
      created_at: m?.created_at ? m.created_at.slice(0, 16).replace("T", " ") : "",
    });
  };
  const run = async () => {
    if (!picked) return;
    setBusy(true);
    setError(null);
    const input = {
      ...Object.fromEntries(
        Object.entries(meta).filter(
          ([k, v]) => !["created_at", "author", "last_modified_by"].includes(k) && v.trim(),
        ),
      ),
      created_at: toIsoDate(meta.created_at),
      ...(picked.kind === "dropped" ? { file_name: picked.meta.file_name } : {}),
    };
    const r = await fetch("/api/scenarios/author", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        picked.kind === "collection" ? { file_id: picked.file_id, input } : { input },
      ),
    });
    setBusy(false);
    if (!r.ok)
      return setError(
        ((await r.json().catch(() => ({}))) as { error?: string }).error ?? "The search failed.",
      );
    setRes((await r.json()) as AuthorResponse);
  };
  const label = !picked
    ? ""
    : picked.kind === "collection"
      ? picked.label
      : picked.kind === "dropped"
        ? picked.meta.file_name
        : "";
  return (
    <div className="space-y-6">
      <Card className="gap-4 py-5">
        <CardHeader className="px-5">
          <CardTitle className="text-base" role="heading" aria-level={2}>
            1. Which document?
          </CardTitle>
          <CardDescription>
            Pick a file whose author is missing or generic (such as “Administrator”), or drop one.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-5">
          {picked ? (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Badge variant="secondary">
                {picked.kind === "collection" ? "From the collection" : "Dropped file"}
              </Badge>
              <span className="font-medium break-all">{label}</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setPicked(null);
                  setRes(null);
                }}
              >
                <ArrowLeft className="size-4" aria-hidden /> Choose another
              </Button>
            </div>
          ) : (
            <FilePicker onPick={pick} />
          )}
        </CardContent>
      </Card>
      {picked ? (
        <Card className="gap-4 py-5">
          <CardHeader className="px-5">
            <CardTitle className="text-base" role="heading" aria-level={2}>
              2. Clues
            </CardTitle>
            <CardDescription>
              Organization, software, date and title are compared with every person&apos;s other
              files. Leave a field empty to use the file&apos;s own value.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 px-5">
            <MetaFields value={meta} onChange={setMeta} own={own} fields={AUTHOR_CLUES} />
            <Button onClick={run} disabled={busy}>
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <UserSearch className="size-4" aria-hidden />
              )}
              Find likely authors
            </Button>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
      {res ? (
        <section
          aria-labelledby="author-results"
          className="space-y-4"
          data-testid="author-results"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="author-results" className="text-lg font-semibold">
              3. Likely authors
            </h2>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <Link href={`/graph?nodes=${encodeURIComponent(res.graph.join(","))}`}>
                  <Network className="size-4" aria-hidden /> Open in link analysis
                </Link>
              </Button>
              <SaveCaseButton
                payload={{
                  scenario: "author",
                  title: `Who wrote: ${label}`,
                  inputs: { target: res.target },
                  results: { leads: res.leads, candidates: res.candidates },
                  summary: res.summary.summary,
                }}
              />
            </div>
          </div>
          {res.recorded_author ? (
            <p className="text-sm text-muted-foreground">
              The file itself names{" "}
              <span className="font-medium text-foreground">“{res.recorded_author}”</span> as
              author; the ranking below ignores that field.
            </p>
          ) : null}
          <SummaryCard summary={res.summary} />
          <Card className="py-4">
            <CardContent className="px-4">
              <LeadList
                testId="author-leads"
                empty="Nobody else's files resemble this one."
                leads={res.leads.map((l) => ({
                  key: `p${l.item.identity_id}`,
                  label: l.item.name,
                  href: `/people/${l.item.identity_id}`,
                  score: l.score,
                  evidence: l.evidence,
                }))}
              />
            </CardContent>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
