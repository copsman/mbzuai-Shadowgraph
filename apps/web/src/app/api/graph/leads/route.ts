import { NextResponse } from "next/server";
import { z } from "zod";
import { DrawnNodeKey, mapPool, rankLeads, type LeadCandidate } from "@sg/core";
import type { JevContent } from "@sg/ai";
import { subgraph } from "@sg/db";
import { ai } from "@/lib/ai";
import { db, rateLimit, requestContext } from "@/lib/server";
import { withErrors } from "@/lib/withErrors";

export const dynamic = "force-dynamic";
const Body = z.object({
  question: z.string().trim().min(3).max(300),
  nodes: z.array(DrawnNodeKey).min(1).max(400),
});
const ROLE: Record<string, string> = { authored_by: "author", last_modified_by: "last editor" };

/**
 * Rank the people in view for a case question (US-18): Jev judges each candidate's metadata facts, code combines the
 * judgment with connectedness and amount of evidence (weights in @sg/core). Without Jev, code-only ranking.
 */
export const POST = withErrors(async (req: Request) => {
  const { log, user } = await requestContext();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid request" }, { status: 400 });
  if (!rateLimit(`leads:${user ?? "anon"}`, 10))
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
  const t0 = Date.now();
  const g = await subgraph(db(), parsed.data.nodes);
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const people = g.nodes.filter((n) => n.type === "person" && !n.generic);
  const candidates: (LeadCandidate & { facts: JevContent })[] = people.map((p) => {
    const mine = g.edges.filter((e) => e.target === p.id && ROLE[e.rule]);
    const files = mine.map((e) => byId.get(e.source)!).filter(Boolean);
    const evidence = mine.map((e) => `${ROLE[e.rule]} of "${byId.get(e.source)?.label}"`);
    return {
      key: p.id,
      label: p.label,
      links: g.edges.filter((e) => e.source === p.id || e.target === p.id).length,
      evidence,
      facts: {
        name: p.label,
        files: files.slice(0, 8).map((f) => {
          const fact: Record<string, JevContent> = {
            title: f.label,
            type: f.kind ?? null,
            organization: f.org ?? null,
          };
          // left out when unknown, never sent as null
          if (f.created_at) fact.created = f.created_at.slice(0, 10);
          return fact;
        }),
        roles: [...new Set(mine.flatMap((e) => ROLE[e.rule] ?? []))],
      },
    };
  });
  const judgments = new Map<string, number>();
  let source = "code";
  if (process.env.JEV_API_KEY && candidates.length) {
    try {
      const { jev } = ai();
      const top = [...candidates].sort((a, b) => b.links - a.links).slice(0, 12);
      const res = await mapPool(top, 4, (c) => jev.leadRelevance(parsed.data.question, c.facts));
      top.forEach((c, i) => judgments.set(c.key, res[i]!.p));
      source = jev.id;
    } catch (err) {
      log.warn({ err }, "lead judgments failed; code-only ranking");
    }
  }
  const ranked = rankLeads(
    candidates.map(({ facts: _facts, ...c }) => c),
    judgments,
  );
  log.info({ candidates: candidates.length, source, ms: Date.now() - t0 }, "graph leads");
  return NextResponse.json({ source, leads: ranked.slice(0, 15) });
});
