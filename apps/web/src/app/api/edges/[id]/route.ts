import { NextResponse } from "next/server";
import { explainEdge } from "@sg/ai";
import { edgeDetail, saveExplanation } from "@sg/db";
import { ai } from "@/lib/ai";
import { db, rateLimit, requestContext } from "@/lib/server";
import { withErrors } from "@/lib/withErrors";

/** Edge evidence; with ?explain=1 also a one-sentence explanation generated once and stored (US-3). */
export const GET = withErrors(
  async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
    const { log, user } = await requestContext();
    const id = Number((await params).id);
    if (!Number.isInteger(id)) return NextResponse.json({ error: "invalid id" }, { status: 400 });
    const e = await edgeDetail(db(), id);
    if (!e) return NextResponse.json({ error: "not found" }, { status: 404 });
    if (new URL(req.url).searchParams.get("explain") === "1" && !e.explanation) {
      if (!rateLimit(`explain:${user ?? "anon"}`, 60))
        return NextResponse.json({ error: "rate limited" }, { status: 429 });
      try {
        const r = await explainEdge(e, process.env.OPENAI_API_KEY ? ai().llm : null);
        await saveExplanation(db(), id, r.text, r.source);
        Object.assign(e, { explanation: r.text, explanation_source: r.source });
      } catch (err) {
        log.error({ err: String(err), edge: id }, "explanation failed");
        return NextResponse.json(
          { ...e, explanation: null, error: "explanation unavailable" },
          { status: 200 },
        );
      }
    }
    return NextResponse.json(e);
  },
);
