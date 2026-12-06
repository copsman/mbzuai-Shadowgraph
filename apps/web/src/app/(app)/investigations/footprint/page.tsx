import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, Camera, Cpu, FileText, Flag, Network, Users } from "lucide-react";
import { collaborators, monthlyActivity } from "@sg/core";
import { templateCaseSummary } from "@sg/ai/scenarios/summary";
import { footprint } from "@sg/db";
import { BarChartCard } from "@/components/charts/BarChartCard";
import { PageHeader } from "@/components/PageHeader";
import { LeadList } from "@/components/scenarios/LeadList";
import { PersonPicker } from "@/components/scenarios/PersonPicker";
import { SaveCaseButton } from "@/components/scenarios/SaveCaseButton";
import { SummaryCard } from "@/components/scenarios/SummaryCard";
import { StatCard } from "@/components/StatCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { flagLabel, fmtDate } from "@/lib/labels";
import { db } from "@/lib/server";
import { readParams, type RawParams } from "@/lib/params";

export const dynamic = "force-dynamic";
export const metadata = { title: "Person footprint" };

const HOW: Record<string, string> = {
  they_edited: "last edited this person's files",
  edited_their_file: "wrote files this person edited",
  same_work_session: "worked in the same session",
};
const counted = (xs: (string | null)[]) =>
  [
    ...xs
      .filter((x): x is string => !!x)
      .reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>()),
  ].sort((a, b) => b[1] - a[1]);

function CountList({
  title,
  icon: Icon,
  items,
}: {
  title: string;
  icon: typeof Cpu;
  items: [string, number][];
}) {
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="px-4">
        <CardTitle className="flex items-center gap-2 text-sm" role="heading" aria-level={3}>
          <Icon className="size-4 text-muted-foreground" aria-hidden /> {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-4">
        {items.length ? (
          <ul className="space-y-1 text-sm">
            {items.slice(0, 8).map(([k, n]) => (
              <li key={k} className="flex justify-between gap-3">
                <span className="truncate">{k}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{n}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">None recorded.</p>
        )}
      </CardContent>
    </Card>
  );
}

export default async function FootprintPage({
  searchParams,
}: {
  searchParams: Promise<RawParams>;
}) {
  const id = Number(readParams(await searchParams).identity);
  const header = (
    <PageHeader
      eyebrow="Investigation"
      title="Person footprint"
      description="Everything one person touched: files over time, spellings of their name, organizations, software and cameras, the people they worked with, and flagged files."
    />
  );
  if (!Number.isInteger(id) || id <= 0)
    return (
      <>
        {header}
        <Card className="max-w-xl py-4">
          <CardContent className="space-y-2 px-4">
            <p className="text-sm font-medium">Whose footprint?</p>
            <PersonPicker basePath="/investigations/footprint" />
          </CardContent>
        </Card>
      </>
    );
  const fp = await footprint(db(), id);
  if (!fp) notFound();
  const months = monthlyActivity(fp.files.map((f) => f.created_at));
  const collab = collaborators(fp.collab);
  const flagged = fp.flags.map((fl) => ({
    ...fl,
    file: fp.files.find((f) => f.id === fl.file_id),
  }));
  const leads = collab.map((c) => ({
    label: c.name,
    score: Math.min(1, c.shared_files / Math.max(1, fp.files.length)),
    evidence: c.how.map((h) => HOW[h] ?? h),
  }));
  const summary = {
    summary: templateCaseSummary({
      scenario: "footprint",
      subject: fp.identity.display_name,
      leads,
      counts: { files: fp.files.length },
    }),
    source: "template",
  };
  return (
    <>
      {header}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">
          <Link href={`/people/${id}`} className="hover:underline">
            {fp.identity.display_name}
          </Link>
        </h2>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/investigations/footprint">Another person</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/graph?node=identity:${id}`}>
              <Network className="size-4" aria-hidden /> Open in link analysis
            </Link>
          </Button>
          <SaveCaseButton
            payload={{
              scenario: "footprint",
              title: `Footprint: ${fp.identity.display_name}`,
              inputs: { identity: id },
              results: { files: fp.files.length, months, collaborators: collab, flags: fp.flags },
              summary: summary.summary,
            }}
          />
        </div>
      </div>
      <div className="mb-4">
        <SummaryCard summary={summary} />
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5" data-testid="footprint-kpis">
        <StatCard label="Files" value={fp.files.length} icon={FileText} />
        <StatCard
          label="Organizations"
          value={counted(fp.files.map((f) => f.company)).length}
          icon={Building2}
        />
        <StatCard
          label="Software"
          value={counted(fp.files.map((f) => f.software)).length}
          icon={Cpu}
        />
        <StatCard label="Collaborators" value={collab.length} icon={Users} />
        <StatCard
          label="Flagged files"
          value={new Set(fp.flags.map((f) => f.file_id)).size}
          icon={Flag}
        />
      </div>
      <BarChartCard
        className="mb-4"
        title="Activity by month"
        description="Files created per month (embedded dates)."
        data={months.map((m) => ({ label: m.month, value: m.files }))}
      />
      <div className="mb-4 grid gap-4 md:grid-cols-3">
        <CountList
          title="Organizations"
          icon={Building2}
          items={counted(fp.files.map((f) => f.company))}
        />
        <CountList title="Software" icon={Cpu} items={counted(fp.files.map((f) => f.software))} />
        <CountList title="Cameras" icon={Camera} items={counted(fp.files.map((f) => f.camera))} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base" role="heading" aria-level={3}>
              Collaborators
            </CardTitle>
            <CardDescription className="text-xs">
              People on the same files or in the same work sessions.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-4">
            <LeadList
              testId="collaborators"
              empty="No collaborators found."
              leads={collab.map((c) => ({
                key: `p${c.identity_id}`,
                label: c.name,
                href: `/people/${c.identity_id}`,
                sublabel: `${c.shared_files} shared file${c.shared_files === 1 ? "" : "s"}`,
                score: Math.min(1, c.shared_files / Math.max(1, fp.files.length)),
                evidence: c.how.map((h) => ({ kind: h, text: HOW[h] ?? h, weight: 0 })),
              }))}
            />
          </CardContent>
        </Card>
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base" role="heading" aria-level={3}>
              Files and flags
            </CardTitle>
            <CardDescription className="text-xs">
              Most recent first; flagged files are marked.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-4">
            <ul className="max-h-[420px] space-y-1.5 overflow-auto text-sm">
              {[...fp.files]
                .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
                .slice(0, 100)
                .map((f) => (
                  <li key={f.id} className="flex flex-wrap items-baseline gap-x-2">
                    <Link href={`/files/${f.id}`} className="truncate hover:underline">
                      {f.title ?? f.file_name}
                    </Link>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {fmtDate(f.created_at, false)}
                    </span>
                    {flagged
                      .filter((x) => x.file_id === f.id)
                      .map((x) => (
                        <Badge key={x.rule} variant="outline" className="text-[10px]">
                          {flagLabel(x.rule)}
                        </Badge>
                      ))}
                  </li>
                ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
