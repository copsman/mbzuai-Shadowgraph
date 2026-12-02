import { notFound } from "next/navigation";
import { getCase } from "@sg/db";
import { CaseResults } from "@/components/scenarios/CaseResults";
import { SCENARIOS } from "@/components/scenarios/catalog";
import { PrintButton } from "@/components/scenarios/PrintButton";
import { BrandMark } from "@/components/shell/Brand";
import { fmtDate } from "@/lib/labels";
import { db } from "@/lib/server";

export const dynamic = "force-dynamic";

/** Printable case report (US-24): no app chrome, black on white, page-break friendly. Save as PDF from the print dialog. */
export default async function CaseReport({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const c = await getCase(db(), id);
  if (!c) notFound();
  const scenario = SCENARIOS.find((s) => s.slug === c.scenario);
  return (
    <main className="mx-auto max-w-3xl bg-background px-6 py-8 text-foreground print:max-w-none print:px-0 print:py-0">
      <div className="mb-6 flex items-center justify-between gap-4 border-b pb-4">
        <div className="flex items-center gap-3">
          <BrandMark className="size-8" />
          <div>
            <p className="text-xs text-muted-foreground">Shadowgraph case report · #{c.id}</p>
            <h1 className="text-xl font-semibold">{c.title}</h1>
          </div>
        </div>
        <PrintButton />
      </div>
      <dl className="mb-6 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Playbook</dt>
        <dd>{scenario?.title ?? c.scenario}</dd>
        <dt className="text-muted-foreground">Saved</dt>
        <dd>
          {fmtDate(c.created_at)} UTC{c.created_by ? ` by ${c.created_by}` : ""}
        </dd>
        <dt className="text-muted-foreground">Printed</dt>
        <dd>{fmtDate(new Date())} UTC</dd>
      </dl>
      {c.summary ? (
        <section className="mb-6 rounded-lg border p-4 text-sm">
          <h2 className="mb-1 font-semibold">Summary</h2>
          <p>{c.summary}</p>
        </section>
      ) : null}
      {c.notes ? (
        <section className="mb-6 rounded-lg border p-4 text-sm whitespace-pre-wrap">
          <h2 className="mb-1 font-semibold">Analyst notes</h2>
          {c.notes}
        </section>
      ) : null}
      <CaseResults scenario={c.scenario} results={c.results} />
      <footer className="mt-8 border-t pt-3 text-xs text-muted-foreground">
        Generated from file metadata only. Every lead lists the metadata behind it; links and rankings are leads to verify, not conclusions.
      </footer>
    </main>
  );
}
