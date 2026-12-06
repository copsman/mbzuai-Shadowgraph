import { NextResponse } from "next/server";
import { z } from "zod";
import { DrawnNodeKey } from "@sg/core";
import { buildGraphFacts, explainGraph } from "@sg/ai";
import { subgraph } from "@sg/db";
import { ai } from "@/lib/ai";
import { db, rateLimit, requestContext } from "@/lib/server";
import { withErrors } from "@/lib/withErrors";

export const dynamic = "force-dynamic";
const Body = z.object({
  nodes: z.array(DrawnNodeKey).min(1).max(400),
  communities: z.record(z.string(), z.number().int().min(0).max(10_000)).default({}),
  /** the links the analyst sees; when given, the summary describes exactly those */
  edges: z
    .array(z.string().regex(/^(e\d+|same:\d+-\d+)$/))
    .max(2000)
    .optional(),
});

/** "Explain this graph" (US-17): facts from the database, a grounded AI summary and group names. */
export const POST = withErrors(async (req: Request) => {
  const { log, user } = await requestContext();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid graph" }, { status: 400 });
  if (!rateLimit(`graph-explain:${user ?? "anon"}`, 15))
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
  const t0 = Date.now();
  const g = await subgraph(db(), parsed.data.nodes, { includeGeneric: true });
  if (parsed.data.edges) {
    const shown = new Set(parsed.data.edges);
    g.edges = g.edges.filter((e) => shown.has(e.id));
  }
  const facts = buildGraphFacts(g.nodes, g.edges, parsed.data.communities);
  try {
    const r = await explainGraph(facts, process.env.OPENAI_API_KEY ? ai().llm : null);
    log.info(
      { nodes: g.nodes.length, source: r.source, grounded: r.grounded, ms: Date.now() - t0 },
      "graph explain",
    );
    return NextResponse.json({ ...r, facts });
  } catch (err) {
    log.error({ err }, "graph explain failed");
    const r = await explainGraph(facts, null);
    return NextResponse.json({
      ...r,
      facts,
      note: "The AI service did not answer; this is the standard summary.",
    });
  }
});
