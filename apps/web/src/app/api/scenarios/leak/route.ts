import { NextResponse } from "next/server";
import { ScenarioRequest, runLeakTrace } from "@/lib/scenarios";
import { rateLimit, requestContext } from "@/lib/server";
import { withErrors } from "@/lib/withErrors";

export const dynamic = "force-dynamic";

/** Leaked-document trace (US-20). Metadata of a dropped file is sent; the file itself never is. */
export const POST = withErrors(async (req: Request) => {
  const { log, user } = await requestContext();
  const parsed = ScenarioRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: "Choose a file or enter its metadata." }, { status: 400 });
  if (!rateLimit(`scenario:${user ?? "anon"}`, 30))
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
  const t0 = Date.now();
  const r = await runLeakTrace(parsed.data);
  if (!r) return NextResponse.json({ error: "file not found" }, { status: 404 });
  log.info(
    {
      scenario: "leak",
      file_id: parsed.data.file_id,
      candidates: r.candidates,
      sources: r.sources.length,
      summary: r.summary.source,
      ms: Date.now() - t0,
    },
    "scenario",
  );
  return NextResponse.json(r);
});
