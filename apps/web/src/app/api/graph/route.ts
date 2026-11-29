import { NextResponse } from "next/server";
import { z } from "zod";
import { neighborhood } from "@sg/db";
import { db, requestContext } from "@/lib/server";

const Query = z.object({
  node: z.string().regex(/^(file|person|identity|software|device):\d+$/),
  generic: z.enum(["0", "1"]).default("0"),
});

export async function GET(req: Request) {
  const { log } = await requestContext();
  const parsed = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "invalid node" }, { status: 400 });
  const [type, id] = parsed.data.node.split(":");
  const t0 = Date.now();
  const g = await neighborhood(
    db(),
    { type: type!, id: Number(id) },
    { includeGeneric: parsed.data.generic === "1" },
  );
  log.info(
    { node: parsed.data.node, nodes: g.nodes.length, edges: g.edges.length, ms: Date.now() - t0 },
    "neighborhood",
  );
  return NextResponse.json(g);
}
