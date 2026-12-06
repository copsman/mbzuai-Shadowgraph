import Link from "next/link";
import { tamperingLeads } from "@sg/core";
import { templateCaseSummary } from "@sg/ai/scenarios/summary";
import { tamperingFiles } from "@sg/db";
import { PageHeader } from "@/components/PageHeader";
import { LeadList } from "@/components/scenarios/LeadList";
import { SaveCaseButton } from "@/components/scenarios/SaveCaseButton";
import { SummaryCard } from "@/components/scenarios/SummaryCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { db } from "@/lib/server";
import { readParams, type RawParams } from "@/lib/params";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tampering and backdating check" };

const KIND: Record<string, string> = {
  created_before_software_release: "Older than its software",
  modified_before_created: "Modified before created",
  date_after_collection: "Date after collection",
  software_type_mismatch: "Software cannot make this type",
  version_sprawl: "Many versions of one title",
};

export default async function TamperingPage({
  searchParams,
}: {
  searchParams: Promise<RawParams>;
}) {
  const sp = readParams(await searchParams);
  const company = sp.company?.trim().slice(0, 100) || undefined;
  const identity = Number(sp.identity) || undefined;
  const leads = tamperingLeads(await tamperingFiles(db(), { company, identity }), 100);
  const scope = company
    ? `organization “${company}”`
    : identity
      ? "this person's files"
      : "the collection";
  const byKind = new Map<string, number>();
  for (const l of leads)
    for (const e of l.evidence) byKind.set(e.kind, (byKind.get(e.kind) ?? 0) + 1);
  const summary = {
    summary: templateCaseSummary({
      scenario: "tampering",
      subject: scope,
      leads: leads.slice(0, 5).map((l) => ({
        label: l.item.title ?? l.item.file_name,
        score: l.score,
        evidence: l.evidence.map((e) => e.text),
      })),
    }),
    source: "template",
  };
  return (
    <>
      <PageHeader
        eyebrow="Investigation"
        title="Tampering and backdating check"
        description="Files whose metadata contradicts itself: dates before their software existed or before creation, software that cannot produce the file type, or many different versions of one title. These are signs to check, not proof."
      />
      <Card className="mb-4 py-4">
        <CardContent className="px-4">
          <form method="get" className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="grid flex-1 gap-1.5">
              <Label htmlFor="company">Limit to an organization (optional)</Label>
              <Input
                id="company"
                name="company"
                defaultValue={company ?? ""}
                placeholder="e.g. EPA — leave empty for the whole collection"
              />
            </div>
            <Button type="submit">Check</Button>
            {company ? (
              <Button asChild variant="ghost">
                <Link href="/investigations/tampering">Whole collection</Link>
              </Button>
            ) : null}
          </form>
        </CardContent>
      </Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <ul className="flex flex-wrap gap-2 text-xs" aria-label="Findings by kind">
          {[...byKind].map(([k, n]) => (
            <li key={k} className="rounded-md bg-warning px-2 py-1 text-warning-foreground">
              {KIND[k] ?? k}: <span className="font-semibold tabular-nums">{n}</span>
            </li>
          ))}
        </ul>
        <SaveCaseButton
          payload={{
            scenario: "tampering",
            title: `Tampering check: ${scope}`,
            inputs: { company: company ?? null, identity: identity ?? null },
            results: {
              leads: leads.slice(0, 50).map((l) => ({
                file_id: l.item.id,
                title: l.item.title,
                score: l.score,
                evidence: l.evidence,
              })),
            },
            summary: summary.summary,
          }}
        />
      </div>
      <div className="mb-4">
        <SummaryCard summary={summary} />
      </div>
      <Card className="py-4">
        <CardContent className="px-4">
          <LeadList
            testId="tampering-leads"
            max={50}
            empty="Nothing suspicious found."
            leads={leads.map((l) => ({
              key: `f${l.item.id}`,
              label: l.item.title ?? l.item.file_name,
              sublabel: [l.item.file_name, l.item.file_type, l.item.software]
                .filter(Boolean)
                .join(" · "),
              href: `/files/${l.item.id}`,
              score: l.score,
              evidence: l.evidence,
            }))}
          />
        </CardContent>
      </Card>
    </>
  );
}
