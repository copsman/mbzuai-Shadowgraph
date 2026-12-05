import { NextResponse } from "next/server";
import { z } from "zod";
import { leakInputFromFile } from "@sg/db";
import { cluesFromFile } from "@/lib/clues";
import { db } from "@/lib/server";
import { withErrors } from "@/lib/withErrors";

export const dynamic = "force-dynamic";

const Query = z.object({ file: z.coerce.number().int().positive() });

/**
 * A collection file's own values for the wizard's clue fields. It reads them with the same function the leak trace
 * uses, so what the wizard shows is what an empty field stands for.
 */
export const GET = withErrors(async (req: Request) => {
  const parsed = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "invalid file" }, { status: 400 });
  const f = await leakInputFromFile(db(), parsed.data.file);
  if (!f) return NextResponse.json({ error: "file not found" }, { status: 404 });
  return NextResponse.json(cluesFromFile(f));
});
