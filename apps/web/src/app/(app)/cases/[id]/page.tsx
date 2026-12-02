import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { getCase } from "@sg/db";
import { PageHeader } from "@/components/PageHeader";
import { CaseResults } from "@/components/scenarios/CaseResults";
import { SCENARIOS } from "@/components/scenarios/catalog";
import { SummaryCard } from "@/components/scenarios/SummaryCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { fmtDate } from "@/lib/labels";
import { db } from "@/lib/server";

export const dynamic = "force-dynamic";

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const c = await getCase(db(), id);
  if (!c) notFound();
  const scenario = SCENARIOS.find((s) => s.slug === c.scenario);
  return (
    <>
      <PageHeader
        eyebrow={`Case #${c.id} · ${scenario?.title ?? c.scenario} · saved ${fmtDate(c.created_at)}${c.created_by ? ` by ${c.created_by}` : ""}`}
        title={c.title}
        actions={
          <Button asChild>
            <Link href={`/cases/${c.id}/report`}>
              <FileText className="size-4" aria-hidden /> Printable report
            </Link>
          </Button>
        }
      />
      {c.summary ? (
        <div className="mb-4">
          <SummaryCard summary={{ summary: c.summary, source: "saved" }} />
        </div>
      ) : null}
      {c.notes ? (
        <Card className="mb-4 py-4">
          <CardContent className="px-4 text-sm whitespace-pre-wrap">
            <p className="mb-1 text-xs font-medium text-muted-foreground">Analyst notes</p>
            {c.notes}
          </CardContent>
        </Card>
      ) : null}
      <CaseResults scenario={c.scenario} results={c.results} />
    </>
  );
}
