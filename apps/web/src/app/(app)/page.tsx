import Link from "next/link";
import {
  ArrowRight,
  Camera,
  Cpu,
  FileText,
  Flag,
  Link2,
  MessageSquareText,
  Search,
  Users,
  type LucideIcon,
} from "lucide-react";
import { collectionStats, overviewStats } from "@sg/db";
import { BarChartCard } from "@/components/charts/BarChartCard";
import { SCENARIOS } from "@/components/scenarios/catalog";
import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FLAG_INFO, flagLabel, humanize } from "@/lib/labels";
import { db } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Overview" };

const START: { href: string; title: string; text: string; icon: LucideIcon }[] = [
  {
    href: "/search",
    title: "Search files",
    text: "Find a document by title, author, organization or software.",
    icon: Search,
  },
  {
    href: "/people",
    title: "Browse people",
    text: "See who produced what, with every name variant merged.",
    icon: Users,
  },
  {
    href: "/ask",
    title: "Ask a question",
    text: "Type a question in plain English and check the query behind the answer.",
    icon: MessageSquareText,
  },
];

function RankedList({
  title,
  description,
  items,
  hrefFor,
  emptyText,
}: {
  title: string;
  description: string;
  items: { id: number; label: string; value: number }[];
  hrefFor: (id: number) => string;
  emptyText: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        <CardTitle className="text-sm">{title}</CardTitle>
        <CardDescription className="text-xs">{description}</CardDescription>
      </CardHeader>
      <CardContent className="px-4">
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{emptyText}</p>
        ) : (
          <ol className="space-y-2">
            {items.map((i) => (
              <li
                key={i.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm"
              >
                <Link href={hrefFor(i.id)} className="truncate hover:underline">
                  {i.label}
                </Link>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {i.value.toLocaleString("en-US")}
                </span>
                <span
                  className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted"
                  aria-hidden
                >
                  <span
                    className="block h-full rounded-full bg-chart-1"
                    style={{ width: `${(i.value / max) * 100}%` }}
                  />
                </span>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

export default async function OverviewPage() {
  const [s, o] = await Promise.all([collectionStats(db()), overviewStats(db())]);
  return (
    <>
      <PageHeader
        title="Overview"
        description={`${s.files.toLocaleString("en-US")} files from the public Govdocs1 corpus, connected by their metadata. Every link shows the fields that created it — treat links as leads to verify, not conclusions.`}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/ask">
                <MessageSquareText className="size-4" aria-hidden />
                Ask a question
              </Link>
            </Button>
            <Button asChild>
              <Link href="/search">
                <Search className="size-4" aria-hidden />
                Search files
              </Link>
            </Button>
          </>
        }
      />

      <section aria-labelledby="investigate" className="mb-8">
        <h2 id="investigate" className="mb-3 text-sm font-semibold">
          Start an investigation
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="scenario-cards">
          {SCENARIOS.map((s) => (
            <Link
              key={s.slug}
              href={`/investigations/${s.slug}`}
              className="group flex flex-col gap-2 rounded-xl border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-accent/40"
            >
              <span className="flex items-center gap-2 font-medium">
                <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                  <s.icon className="size-4" aria-hidden />
                </span>
                {s.title}
              </span>
              <span className="text-sm text-muted-foreground">{s.question}</span>
            </Link>
          ))}
        </div>
      </section>

      <section aria-labelledby="start" className="mb-8">
        <h2 id="start" className="mb-3 text-sm font-semibold">
          Or explore
        </h2>
        <div className="grid gap-3 md:grid-cols-3">
          {START.map((c) => (
            <Link
              key={c.href}
              href={c.href}
              className="group flex items-start gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-accent/40"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                <c.icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-1 font-medium">
                  {c.title}
                  <ArrowRight
                    className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100"
                    aria-hidden
                  />
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{c.text}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section aria-labelledby="kpis" className="mb-8">
        <h2 id="kpis" className="sr-only">
          Collection in numbers
        </h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6" data-testid="kpis">
          <StatCard
            label="Files parsed"
            value={s.parsed}
            hint={`of ${s.files.toLocaleString("en-US")} files`}
            icon={FileText}
          />
          <StatCard
            label="People (identities)"
            value={s.identities}
            hint={`${s.persons.toLocaleString("en-US")} name values`}
            icon={Users}
          />
          <StatCard label="Software products" value={s.software} icon={Cpu} />
          <StatCard label="Cameras" value={s.devices} icon={Camera} />
          <StatCard
            label="Explained links"
            value={s.edges}
            hint="generic values excluded"
            icon={Link2}
          />
          <StatCard
            label="Consistency flags"
            value={s.flags}
            hint="dates that do not add up"
            icon={Flag}
          />
        </div>
      </section>

      <section aria-labelledby="charts" className="mb-8">
        <h2 id="charts" className="sr-only">
          Charts
        </h2>
        <div className="grid gap-4 lg:grid-cols-3">
          <BarChartCard
            className="lg:col-span-3"
            title="Files by year created"
            description="Embedded creation dates (never file-system dates)."
            data={o.years.map((y) => ({ label: String(y.year), value: y.n }))}
            footnote={`${o.undated.toLocaleString("en-US")} files have no plausible creation date (missing, before 1985 or after 2010) and are not shown.`}
          />
          <BarChartCard
            title="Categories"
            description="Assigned by Jev from metadata only."
            orientation="rows"
            data={s.categories.map((c) => ({ label: humanize(c.category), value: c.n }))}
          />
          <BarChartCard
            title="File types"
            description="The ten most common formats."
            orientation="rows"
            data={s.types.slice(0, 10).map((t) => ({ label: t.file_type, value: t.n }))}
          />
          <Card className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-sm">Consistency flags</CardTitle>
              <CardDescription className="text-xs">
                Metadata that contradicts itself — worth a closer look.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 px-4">
              {o.flags.length === 0 ? (
                <p className="text-sm text-muted-foreground">No flags.</p>
              ) : null}
              {o.flags.map((f) => (
                <div key={f.rule} className="flex items-start justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">{flagLabel(f.rule)}</p>
                    <p className="text-xs text-muted-foreground">
                      {FLAG_INFO[f.rule]?.description}
                    </p>
                  </div>
                  <span className="rounded-md bg-warning px-2 py-0.5 text-xs font-medium text-warning-foreground tabular-nums">
                    {f.n.toLocaleString("en-US")}
                  </span>
                </div>
              ))}
              {o.flagged.length ? (
                <div className="border-t pt-3">
                  <p className="mb-1.5 text-xs text-muted-foreground">Examples</p>
                  <ul className="space-y-1 text-sm">
                    {o.flagged.map((f) => (
                      <li key={`${f.id}-${f.rule}`} className="truncate">
                        <Link href={`/files/${f.id}`} className="hover:underline">
                          {f.title ?? f.file_name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </section>

      <section aria-labelledby="top" className="grid gap-4 lg:grid-cols-2">
        <h2 id="top" className="sr-only">
          Most active
        </h2>
        <RankedList
          title="Most active people"
          description="Identities with the most files (generic names such as “Administrator” excluded)."
          items={o.topIdentities.map((i) => ({
            id: i.id,
            label: i.display_name,
            value: i.file_count,
          }))}
          hrefFor={(id) => `/people/${id}`}
          emptyText="Run identity resolution to see people."
        />
        <RankedList
          title="Most used software"
          description="Authoring tools behind the files (very common tools are treated as generic and excluded)."
          items={o.topSoftware.map((i) => ({
            id: i.id,
            label: i.display_name,
            value: i.file_count,
          }))}
          hrefFor={(id) => `/hubs/software/${id}`}
          emptyText="No software recorded."
        />
      </section>
    </>
  );
}
