"use client";

import Link from "next/link";
import { ArrowLeft, Loader2, Network, Search } from "lucide-react";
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
import { Timeline } from "./Timeline";

interface Ev {
  kind: string;
  text: string;
  weight: number;
}
interface LeakResponse {
  input: Record<string, string | null>;
  candidates: number;
  sources: {
    item: {
      id: number;
      file_name: string;
      title: string | null;
      created_at: string | null;
      company: string | null;
    };
    score: number;
    evidence: Ev[];
  }[];
  suspects: { item: { identity_id: number; name: string }; score: number; evidence: Ev[] }[];
  timeline: { at: string; file_id: number; file_name: string; label: string; score: number }[];
  summary: { summary: string; source: string };
  graph: string[];
}

/** Leaked-document trace (US-20): 1. what leaked → 2. check the metadata → 3. sources, suspects, timeline, summary. */
export function LeakTrace({ initial = null }: { initial?: Picked | null }) {
  const [picked, setPicked] = useState<Picked | null>(initial);
  const own = useFileClues(picked);
  const [meta, setMeta] = useState<EditableMeta>(emptyMeta);
  const [res, setRes] = useState<LeakResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = (p: Picked) => {
    setPicked(p);
    setRes(null);
    const m = p.kind === "dropped" ? p.meta : null;
    setMeta({
      title: m?.title ?? "",
      author: m?.author ?? "",
      last_modified_by: m?.last_modified_by ?? "",
      company: m?.company ?? "",
      software: m?.software ?? "",
      created_at: m?.created_at ? m.created_at.slice(0, 16).replace("T", " ") : "",
    });
  };
  const trace = async () => {
    if (!picked) return;
    setBusy(true);
    setError(null);
    const input = {
      ...(picked.kind === "dropped"
        ? { sha256: picked.meta.sha256, file_name: picked.meta.file_name }
        : {}),
      ...Object.fromEntries(
        Object.entries(meta).filter(([k, v]) => k !== "created_at" && v.trim()),
      ),
      created_at: toIsoDate(meta.created_at),
    };
    const r = await fetch("/api/scenarios/leak", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        picked.kind === "collection" ? { file_id: picked.file_id, input } : { input },
      ),
    });
    setBusy(false);
    if (!r.ok)
      return setError(
        ((await r.json().catch(() => ({}))) as { error?: string }).error ?? "The trace failed.",
      );
    setRes((await r.json()) as LeakResponse);
  };
  const label = !picked
    ? ""
    : picked.kind === "collection"
      ? picked.label
      : picked.kind === "dropped"
        ? picked.meta.file_name
        : "The leaked copy, described below";
  // a described copy needs at least one known field before it can be traced
  const nothingKnown = picked?.kind === "described" && !Object.values(meta).some((v) => v.trim());

  return (
    <div className="space-y-6">
      <Card className="gap-4 py-5">
        <CardHeader className="px-5">
          <CardTitle className="text-base" role="heading" aria-level={2}>
            1. What leaked?
          </CardTitle>
          <CardDescription>
            Choose the leaked document itself: find it in the collection (it is then left out of the
            results), drop the copy you have, or type in its details if you have no file. A dropped
            file is read in your browser and never uploaded.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-5">
          {picked ? (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Badge variant="secondary">
                {picked.kind === "collection"
                  ? "From the collection"
                  : picked.kind === "dropped"
                    ? "Dropped file"
                    : "Described"}
              </Badge>
              <span className="font-medium break-all">{label}</span>
              {picked.kind === "dropped" ? (
                <span className="font-mono text-xs text-muted-foreground">
                  SHA-256 {picked.meta.sha256.slice(0, 16)}…
                </span>
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setPicked(null);
                  setRes(null); // old results must not stay under a new input
                }}
              >
                <ArrowLeft className="size-4" aria-hidden /> Choose another
              </Button>
            </div>
          ) : (
            <FilePicker
              onPick={pick}
              describe="No file at hand? In the next step you type the title, author, organization, software or creation time you know."
            />
          )}
        </CardContent>
      </Card>

      {picked ? (
        <Card className="gap-4 py-5">
          <CardHeader className="px-5">
            <CardTitle className="text-base" role="heading" aria-level={2}>
              2. Check what we know about it
            </CardTitle>
            <CardDescription>
              {picked.kind === "collection"
                ? "The file's own metadata is used. Fill in anything you know that differs in the leaked copy (for example a changed title); leave the rest empty."
                : picked.kind === "dropped"
                  ? `Read from the file: ${picked.meta.read.join(", ")}. Correct or complete the fields if you know more.`
                  : "Fill in what you know about the leaked copy. One field is enough to start; more fields give better leads."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 px-5">
            <MetaFields value={meta} onChange={setMeta} own={own} />
            <Button onClick={trace} disabled={busy || nothingKnown}>
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Search className="size-4" aria-hidden />
              )}
              Trace the leak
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
        <section aria-labelledby="results-h" className="space-y-4" data-testid="leak-results">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="results-h" className="text-lg font-semibold">
              3. Results
            </h2>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <Link href={`/graph?nodes=${encodeURIComponent(res.graph.join(","))}`}>
                  <Network className="size-4" aria-hidden /> Open in link analysis
                </Link>
              </Button>
              <SaveCaseButton
                payload={{
                  scenario: "leak",
                  title: `Leak trace: ${label}`,
                  inputs: {
                    picked:
                      picked?.kind === "collection"
                        ? { file_id: picked.file_id }
                        : { file_name: label },
                    meta: res.input,
                  },
                  results: {
                    sources: res.sources,
                    suspects: res.suspects,
                    timeline: res.timeline,
                    candidates: res.candidates,
                  },
                  summary: res.summary.summary,
                }}
              />
            </div>
          </div>
          <SummaryCard summary={res.summary} />
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="text-base" role="heading" aria-level={3}>
                  Where it likely came from
                </CardTitle>
                <CardDescription className="text-xs">
                  {res.candidates} files compared; {res.sources.length} had enough evidence to list,
                  strongest first.
                </CardDescription>
              </CardHeader>
              <CardContent className="px-4">
                <LeadList
                  testId="leak-sources"
                  empty={
                    picked?.kind === "collection"
                      ? "No other file resembles it closely. If the file you chose is the original rather than the leaked copy, choose another and use “Describe it” instead."
                      : "No file in the collection resembles it closely. Try adding a title or author you know."
                  }
                  leads={res.sources.map((s) => ({
                    key: `f${s.item.id}`,
                    label: s.item.title || s.item.file_name,
                    sublabel: [s.item.file_name, s.item.company].filter(Boolean).join(" · "),
                    href: `/files/${s.item.id}`,
                    score: s.score,
                    evidence: s.evidence,
                  }))}
                />
              </CardContent>
            </Card>
            <Card className="gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="text-base" role="heading" aria-level={3}>
                  People to talk to
                </CardTitle>
                <CardDescription className="text-xs">
                  Authors and last editors of those files, weighted by how strong each source is.
                </CardDescription>
              </CardHeader>
              <CardContent className="px-4">
                <LeadList
                  testId="leak-suspects"
                  empty="No named person is linked to the likely sources."
                  leads={res.suspects.map((s) => ({
                    key: `p${s.item.identity_id}`,
                    label: s.item.name,
                    href: `/people/${s.item.identity_id}`,
                    score: s.score,
                    evidence: s.evidence,
                  }))}
                />
              </CardContent>
            </Card>
          </div>
          <Card className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base" role="heading" aria-level={3}>
                Timeline
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4">
              <Timeline
                events={res.timeline.map((t) => ({
                  at: t.at,
                  label: t.label,
                  href: `/files/${t.file_id}`,
                  note: `${t.file_name} · source score ${Math.round(t.score * 100)}`,
                }))}
              />
            </CardContent>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
