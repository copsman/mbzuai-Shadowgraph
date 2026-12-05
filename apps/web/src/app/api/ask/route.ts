import { NextResponse } from "next/server";
import { z } from "zod";
import { CacheMissError, ask } from "@sg/ai";
import { logAsk, readonlyExecutor } from "@sg/db";
import { ai } from "@/lib/ai";
import { ASK_NOT_RECORDED, askSetup } from "@/lib/aiOptions";
import { db, rateLimit, requestContext } from "@/lib/server";
import { withErrors } from "@/lib/withErrors";

const Body = z.object({ question: z.string().trim().min(3).max(500) });

/** Natural-language questions (US-8) with layered safety (US-9). Every question is logged. */
export const POST = withErrors(async (req: Request) => {
  const { log, user } = await requestContext();
  if (!rateLimit(`ask:${user ?? req.headers.get("x-forwarded-for") ?? "anon"}`, 20))
    return NextResponse.json(
      { error: "Too many questions; try again in a minute." },
      { status: 429 },
    );
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success)
    return NextResponse.json({ error: "Question must be 3-500 characters." }, { status: 400 });
  const setup = askSetup();
  if (!setup.available)
    return NextResponse.json(
      { error: "Question answering is not configured (OPENAI_API_KEY missing)." },
      { status: 503 },
    );
  const t0 = Date.now();
  try {
    const { jev, llm } = ai();
    const result = await ask(parsed.data.question, {
      jev: setup.screen ? jev : null,
      llm,
      execute: readonlyExecutor(),
    });
    const latency = Date.now() - t0;
    await logAsk(db(), {
      user_ref: user,
      question: parsed.data.question,
      outcome: result.outcome,
      blocked_layer: result.blocked_layer,
      sql: result.sql,
      row_count: result.row_count,
      latency_ms: latency,
      error: result.outcome === "error" ? result.reason : null,
    });
    log.info(
      { outcome: result.outcome, layer: result.blocked_layer, rows: result.row_count, ms: latency },
      "ask",
    );
    return NextResponse.json({ ...result, latency_ms: latency });
  } catch (err) {
    log.error({ err: String(err) }, "ask failed");
    await logAsk(db(), {
      user_ref: user,
      question: parsed.data.question,
      outcome: "error",
      blocked_layer: null,
      sql: null,
      row_count: 0,
      latency_ms: Date.now() - t0,
      error: String(err).slice(0, 300),
    }).catch(() => undefined);
    if (err instanceof CacheMissError)
      return NextResponse.json({ error: ASK_NOT_RECORDED, code: "not_recorded" }, { status: 503 });
    return NextResponse.json(
      { error: "The question could not be answered right now." },
      { status: 502 },
    );
  }
});
