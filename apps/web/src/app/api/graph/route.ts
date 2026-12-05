import { NextResponse } from "next/server";
import { z } from "zod";
import { NodeKey, parseNodeKey } from "@sg/core";
import { neighborhood } from "@sg/db";
import { db, requestContext } from "@/lib/server";
import { withErrors } from "@/lib/withErrors";

const Query = z.object({
  node: NodeKey,
  generic: z.enum(["0", "1"]).default("0"),
});

export const GET = withErrors(async (req: Request) => {
  const { log } = await requestContext();
  const parsed = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "invalid node" }, { status: 400 });
  const start = parseNodeKey(parsed.data.node)!;
  const t0 = Date.now();
  const g = await neighborhood(db(), start, { includeGeneric: parsed.data.generic === "1" });
  log.info(
    { node: parsed.data.node, nodes: g.nodes.length, edges: g.edges.length, ms: Date.now() - t0 },
    "neighborhood",
  );
  return NextResponse.json(g);
});
