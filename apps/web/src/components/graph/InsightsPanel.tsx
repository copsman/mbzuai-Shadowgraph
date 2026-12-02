"use client";

import { Loader2, MessageSquareText, Sparkles, Trophy } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { WNode } from "@/lib/graph/analysis";
import { api } from "./useGraphData";

export interface GroupInfo {
  id: number;
  size: number;
  color: string;
  name: string;
  lead?: WNode;
}
interface Explanation {
  summary: string;
  source: string;
  grounded: boolean;
  groups: { id: number; name: string; source: string }[];
  entities: { key: string; label: string }[];
  note?: string;
}
interface Lead {
  key: string;
  label: string;
  score: number;
  links: number;
  evidence: string[];
  parts: { judgment: number | null; connectedness: number; evidence: number };
}

/** Collect the file ids an Ask answer returned (file_id, file_a, file_b columns). */
export function fileKeysFromRows(rows: Record<string, unknown>[], max = 30): string[] {
  const out = new Set<string>();
  for (const r of rows)
    for (const c of ["file_id", "file_a", "file_b"]) {
      const v = Number(r[c]);
      if (Number.isInteger(v) && v > 0) out.add(`file:${v}`);
      if (out.size >= max) return [...out];
    }
  return [...out];
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

/** AI and analysis insights on what is visible: summary, groups, bridges, lead ranking and questions. */
export function InsightsPanel({
  visibleKeys,
  visibleEdges,
  communities,
  groups,
  brokers,
  onSelect,
  onGroupNames,
  onLoadFiles,
}: {
  visibleKeys: string[];
  visibleEdges: string[];
  communities: Record<string, number>;
  groups: GroupInfo[];
  brokers: { node: WNode; score: number }[];
  onSelect: (id: string) => void;
  onGroupNames: (names: Record<number, string>) => void;
  onLoadFiles: (keys: string[]) => Promise<void> | void;
}) {
  const [explain, setExplain] = useState<Explanation | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leadQ, setLeadQ] = useState("");
  const [leads, setLeads] = useState<{ source: string; leads: Lead[] } | null>(null);
  const [askQ, setAskQ] = useState("");
  const [asked, setAsked] = useState<string | null>(null);

  const call = async (what: string, fn: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(null);
    }
  };
  const nodes = visibleKeys.filter((k) => !k.startsWith("identity:"));

  return (
    <div className="space-y-6 text-sm" data-testid="insights">
      <Section title="Explain this graph">
        <Button
          size="sm"
          onClick={() =>
            call("explain", async () => {
              const r = await api.post<Explanation>("/api/graph/explain", {
                nodes,
                edges: visibleEdges,
                communities,
              });
              setExplain(r);
              onGroupNames(Object.fromEntries(r.groups.map((g) => [g.id, g.name])));
            })
          }
          disabled={!nodes.length || busy !== null}
        >
          {busy === "explain" ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <Sparkles className="size-4" aria-hidden />
          )}
          Explain what I see
        </Button>
        {explain ? (
          <div
            className="space-y-2 rounded-md border bg-accent/30 p-3"
            data-testid="graph-summary"
            aria-live="polite"
          >
            <p>{explain.summary}</p>
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="outline">
                {explain.source === "template" ? "standard summary" : `AI (${explain.source})`}
              </Badge>
              <Badge variant="secondary">
                {explain.source === "template"
                  ? "built from the graph"
                  : "checked against the graph"}
              </Badge>
            </div>
            {explain.entities.length ? (
              <div className="flex flex-wrap gap-1.5" aria-label="Mentioned items">
                {explain.entities.map((e) => (
                  <Button
                    key={e.key}
                    size="sm"
                    variant="secondary"
                    className="h-6 px-2 text-xs"
                    onClick={() => onSelect(e.key)}
                  >
                    {e.label}
                  </Button>
                ))}
              </div>
            ) : null}
            {explain.note ? <p className="text-xs text-muted-foreground">{explain.note}</p> : null}
          </div>
        ) : null}
      </Section>

      <Section title={`Groups (${groups.length})`}>
        {groups.length ? (
          <ul className="space-y-1">
            {groups.slice(0, 8).map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-muted"
                  onClick={() => g.lead && onSelect(g.lead.id)}
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: g.color }}
                    aria-hidden
                  />
                  <span className="flex-1 truncate">{g.name}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{g.size}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">Groups appear once items are linked.</p>
        )}
      </Section>

      <Section title="Bridges between groups">
        {brokers.length ? (
          <ul className="space-y-1">
            {brokers.map((b) => (
              <li key={b.node.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-muted"
                  onClick={() => onSelect(b.node.id)}
                >
                  <span className="flex-1 truncate">{b.node.label}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {b.score.toFixed(2)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">No item connects separate groups yet.</p>
        )}
      </Section>

      <Section title="Rank people for a question">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void call("leads", async () =>
              setLeads(await api.post("/api/graph/leads", { question: leadQ, nodes })),
            );
          }}
        >
          <Input
            value={leadQ}
            onChange={(e) => setLeadQ(e.target.value)}
            placeholder="e.g. Who prepared the budget files?"
            aria-label="Lead question"
            className="h-8"
          />
          <Button size="sm" type="submit" disabled={leadQ.trim().length < 3 || busy !== null}>
            {busy === "leads" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Trophy className="size-4" aria-hidden />
            )}
            Rank
          </Button>
        </form>
        {leads ? (
          <div className="space-y-2" data-testid="leads">
            <p className="text-xs text-muted-foreground">
              {leads.source === "code"
                ? "Ranked by links and evidence (AI judgment unavailable)."
                : `AI judgment (${leads.source}) combined with links and evidence; weights are fixed in code.`}
            </p>
            {leads.leads.length === 0 ? (
              <p className="text-xs text-muted-foreground">No people in view.</p>
            ) : null}
            <ol className="space-y-2">
              {leads.leads.slice(0, 8).map((l) => (
                <li key={l.key} className="rounded-md border p-2">
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 text-left"
                    onClick={() => onSelect(l.key)}
                  >
                    <span className="flex-1 truncate font-medium">{l.label}</span>
                    <span className="text-xs tabular-nums">{Math.round(l.score * 100)}</span>
                  </button>
                  <span
                    className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted"
                    aria-hidden
                  >
                    <span
                      className="block h-full rounded-full bg-chart-1"
                      style={{ width: `${l.score * 100}%` }}
                    />
                  </span>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {l.parts.judgment !== null ? `AI ${l.parts.judgment.toFixed(2)} · ` : ""}
                    {l.links} links · {l.evidence.length} evidence item
                    {l.evidence.length === 1 ? "" : "s"}
                  </p>
                  {l.evidence.length ? (
                    <p className="mt-0.5 truncate text-xs">{l.evidence.slice(0, 2).join("; ")}</p>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </Section>

      <Section title="Ask the graph">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void call("ask", async () => {
              const r = await api.post<{
                outcome: string;
                summary: string | null;
                rows: Record<string, unknown>[];
                reason: string | null;
              }>("/api/ask", { question: askQ });
              if (r.outcome !== "answered") {
                setAsked(`Not answered (${r.outcome}${r.reason ? `: ${r.reason}` : ""}).`);
                return;
              }
              const keys = fileKeysFromRows(r.rows);
              if (keys.length) await onLoadFiles(keys);
              setAsked(
                `${r.summary ?? ""} ${keys.length ? `Added ${keys.length} file${keys.length === 1 ? "" : "s"} to the graph.` : "The answer has no files to add."}`.trim(),
              );
            });
          }}
        >
          <Input
            value={askQ}
            onChange={(e) => setAskQ(e.target.value)}
            placeholder="e.g. Files created by Smith in 2004"
            aria-label="Question for the graph"
            className="h-8"
          />
          <Button size="sm" type="submit" disabled={askQ.trim().length < 3 || busy !== null}>
            {busy === "ask" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <MessageSquareText className="size-4" aria-hidden />
            )}
            Ask
          </Button>
        </form>
        {asked ? (
          <p className="text-xs" aria-live="polite">
            {asked}
          </p>
        ) : null}
      </Section>
      {error ? (
        <p
          role="alert"
          className="rounded-md bg-warning px-2 py-1.5 text-xs text-warning-foreground"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
