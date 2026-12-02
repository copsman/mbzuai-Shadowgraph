import Link from "next/link";
import { ArrowRight, FolderOpen } from "lucide-react";
import { listCases } from "@sg/db";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { SCENARIOS } from "@/components/scenarios/catalog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { fmtDate } from "@/lib/labels";
import { db } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Investigations" };

export default async function InvestigationsPage() {
  const cases = await listCases(db(), 15);
  return (
    <>
      <PageHeader
        title="Investigations"
        description="Ready-made playbooks for common cases. Each one walks you through the steps, ranks leads with the evidence behind them, and can be saved as a case with a printable report."
      />
      <section aria-labelledby="playbooks" className="mb-8">
        <h2 id="playbooks" className="sr-only">
          Playbooks
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {SCENARIOS.map((s) => (
            <Link
              key={s.slug}
              href={`/investigations/${s.slug}`}
              className="group flex gap-4 rounded-xl border bg-card p-5 transition-colors hover:border-primary/40 hover:bg-accent/30"
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                <s.icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-base font-semibold">
                  {s.title}
                  <ArrowRight
                    className="size-4 opacity-0 transition-opacity group-hover:opacity-100"
                    aria-hidden
                  />
                </span>
                <span className="mt-1 block text-sm font-medium text-foreground/80">
                  {s.question}
                </span>
                <span className="mt-1 block text-sm text-muted-foreground">{s.description}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-base" role="heading" aria-level={2}>
            Saved cases
          </CardTitle>
          <CardDescription className="text-xs">
            Investigations saved with their evidence; open one for the printable report.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-4">
          {cases.length === 0 ? (
            <EmptyState icon={FolderOpen} title="No saved cases yet">
              Run a playbook and choose “Save case”.
            </EmptyState>
          ) : (
            <ul className="divide-y">
              {cases.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <Badge variant="secondary">
                    {SCENARIOS.find((s) => s.slug === c.scenario)?.title ?? c.scenario}
                  </Badge>
                  <Link
                    href={`/cases/${c.id}`}
                    className="min-w-0 flex-1 truncate font-medium hover:underline"
                  >
                    {c.title}
                  </Link>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {fmtDate(c.created_at)}
                    {c.created_by ? ` · ${c.created_by}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
