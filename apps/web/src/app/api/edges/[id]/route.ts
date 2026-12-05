import { NextResponse } from "next/server";
import { explainEdge } from "@sg/ai";
import { edgeDetail, saveExplanation } from "@sg/db";
import { ai } from "@/lib/ai";
import { edgeExplanationMode, explanationIsCurrent } from "@/lib/explanations";
import { db, rateLimit, requestContext } from "@/lib/server";
import { withErrors } from "@/lib/withErrors";

/**
 * Edge evidence; with ?explain=1 also a one-sentence explanation, generated once and stored (US-3). The template
 * writes it unless EDGE_EXPLANATIONS=llm (see lib/explanations); a stored one from the other mode is withheld and
 * regenerated on the next ?explain=1.
 */
export const GET = withErrors(
  async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
    const { log, user } = await requestContext();
    const id = Number((await params).id);
    if (!Number.isInteger(id)) return NextResponse.json({ error: "invalid id" }, { status: 400 });
    const e = await edgeDetail(db(), id);
    if (!e) return NextResponse.json({ error: "not found" }, { status: 404 });
    const mode = edgeExplanationMode();
    if (explanationIsCurrent(e, mode)) return NextResponse.json(e);
    Object.assign(e, { explanation: null, explanation_source: null });
    if (new URL(req.url).searchParams.get("explain") !== "1") return NextResponse.json(e);
    if (!rateLimit(`explain:${user ?? "anon"}`, 60))
      return NextResponse.json({ error: "rate limited" }, { status: 429 });
    try {
      const r = await explainEdge(e, mode === "llm" ? ai().llm : null);
      await saveExplanation(db(), id, r.text, r.source);
      Object.assign(e, { explanation: r.text, explanation_source: r.source });
    } catch (err) {
      log.error({ err: String(err), edge: id }, "explanation failed");
      return NextResponse.json(
        { ...e, explanation: null, error: "explanation unavailable" },
        { status: 200 },
      );
    }
    return NextResponse.json(e);
  },
);
