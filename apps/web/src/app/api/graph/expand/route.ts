import { NextResponse } from "next/server";
import { z } from "zod";
import { NodeKey } from "@sg/core";
import { expandNodes } from "@sg/db";
import { db, requestContext } from "@/lib/server";
import { withErrors } from "@/lib/withErrors";

export const dynamic = "force-dynamic";
const Query = z.object({
  nodes: z
    .string()
    .transform((s) => s.split(",").filter(Boolean))
    .pipe(z.array(NodeKey).min(1).max(20)),
  generic: z.enum(["0", "1"]).default("0"),
  cap: z.coerce.number().int().min(1).max(200).default(25),
});

/** One hop around the given nodes, for the link-analysis workspace (US-14). */
export const GET = withErrors(async (req: Request) => {
  const { log } = await requestContext();
  const parsed = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "invalid nodes" }, { status: 400 });
  const t0 = Date.now();
  const g = await expandNodes(db(), parsed.data.nodes, {
    includeGeneric: parsed.data.generic === "1",
    cap: parsed.data.cap,
  });
  log.info(
    { nodes: parsed.data.nodes, out: g.nodes.length, edges: g.edges.length, ms: Date.now() - t0 },
    "graph expand",
  );
  return NextResponse.json(g);
});
