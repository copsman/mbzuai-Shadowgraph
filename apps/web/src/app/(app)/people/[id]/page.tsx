import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, CalendarRange, Cpu, FileText, Fingerprint } from "lucide-react";
import { identityProfile } from "@sg/db";
import Graph from "@/components/Graph";
import { OpenInGraph } from "@/components/OpenInGraph";
import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { GenericBadge } from "@/components/GenericBadge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fmtDate, humanize, modelLabel, noun } from "@/lib/labels";
import { db } from "@/lib/server";

export const dynamic = "force-dynamic";

/** Identity profile (US-6). URL accepts an identity id or "person-<id>" (resolved to its identity). */
export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const raw = (await params).id;
  let identityId = Number(raw);
  if (raw.startsWith("person-")) {
    const [p] = await db()<
      { identity_id: number | null }[]
    >`select identity_id::int from persons where id = ${Number(raw.slice(7)) || 0}`;
    if (!p?.identity_id) notFound();
    identityId = p.identity_id;
  }
  if (!Number.isInteger(identityId)) notFound();
  const d = await identityProfile(db(), identityId);
  if (!d) notFound();
  const years = d.files
    .map((f) => (f.created_at ? new Date(f.created_at).getUTCFullYear() : null))
    .filter((y): y is number => !!y && y >= 1985 && y <= 2010);
  const software = [...new Set(d.files.map((f) => f.software).filter(Boolean))].slice(
    0,
    10,
  ) as string[];
  const orgs = [...new Set(d.files.map((f) => f.company).filter(Boolean))].slice(0, 10) as string[];
  const decisionTone = (x: string): "default" | "destructive" | "secondary" =>
    x === "same" ? "default" : x === "different" ? "destructive" : "secondary";

  return (
    <>
      <PageHeader
        eyebrow={`Person · identity #${identityId}`}
        title={String(d.identity.display_name)}
        description="Name variants that identity resolution merged into one person. Merges are leads to verify."
        actions={<OpenInGraph node={`identity:${identityId}`} />}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Name variants" value={d.aliases.length} icon={Fingerprint} />
        <StatCard label="Files" value={d.files.length} icon={FileText} />
        <StatCard
          label="Active years"
          value={years.length ? `${Math.min(...years)}–${Math.max(...years)}` : "—"}
          icon={CalendarRange}
        />
        <StatCard label="Organizations" value={orgs.length} icon={Building2} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base" role="heading" aria-level={2}>
                Name variants
              </CardTitle>
              <CardDescription className="text-xs">
                How this person is written in the metadata.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-4">
              <ul className="space-y-2 text-sm">
                {d.aliases.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium">{a.display_name}</span>
                    <span className="text-xs text-muted-foreground">
                      {a.file_count} {noun(Number(a.file_count), "file")}
                      {a.variants.length > 1
                        ? ` · spellings: ${a.variants.slice(0, 4).join(", ")}`
                        : ""}
                    </span>
                    {a.is_generic ? <GenericBadge /> : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base" role="heading" aria-level={2}>
                Context
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 px-4 text-sm">
              <div>
                <p className="mb-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Building2 className="size-3.5" aria-hidden /> Organizations
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {orgs.length
                    ? orgs.map((o) => (
                        <Badge key={o} variant="secondary">
                          {o}
                        </Badge>
                      ))
                    : "—"}
                </div>
              </div>
              <div>
                <p className="mb-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Cpu className="size-3.5" aria-hidden /> Software
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {software.length
                    ? software.map((s) => (
                        <Badge key={s} variant="outline">
                          {s}
                        </Badge>
                      ))
                    : "—"}
                </div>
              </div>
            </CardContent>
          </Card>
          {d.decisions.length ? (
            <Card className="gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="text-base" role="heading" aria-level={2}>
                  Identity decisions
                </CardTitle>
                <CardDescription className="text-xs">
                  Decided by{" "}
                  <Link href="/help#models" className="underline-offset-2 hover:underline">
                    {modelLabel(d.decisions[0]!.source)}
                  </Link>
                  . The same-person probability is the model&apos;s calibrated estimate that the two
                  names belong to one person.
                </CardDescription>
              </CardHeader>
              <CardContent className="px-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">Pair</TableHead>
                      <TableHead>Decision</TableHead>
                      <TableHead className="pr-4 text-right">Same-person probability</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.decisions.slice(0, 12).map((x, i) => (
                      <TableRow key={i}>
                        <TableCell className="pl-4 text-xs whitespace-normal">
                          {String(x.a_name)} ↔ {String(x.b_name)}
                        </TableCell>
                        <TableCell>
                          <Badge variant={decisionTone(String(x.decision))}>
                            {String(x.decision)}
                          </Badge>
                        </TableCell>
                        <TableCell className="pr-4 text-right tabular-nums">
                          {Number(x.p_same ?? 0).toFixed(2)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          ) : null}
        </div>
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base" role="heading" aria-level={2}>
              Files
            </CardTitle>
            <CardDescription className="text-xs">
              {d.files.length > 100
                ? `First 100 of ${d.files.length}.`
                : `${d.files.length} ${noun(d.files.length, "file")}.`}{" "}
              Role says how the person appears in each file.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">File</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead className="hidden sm:table-cell">As</TableHead>
                  <TableHead className="pr-4">Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {d.files.slice(0, 100).map((f) => (
                  <TableRow key={`${f.id}-${f.role}`}>
                    <TableCell className="max-w-[280px] truncate pl-4">
                      <Link href={`/files/${f.id}`} className="font-medium hover:underline">
                        {f.title ?? f.file_name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-xs">{humanize(f.role)}</TableCell>
                    <TableCell className="hidden max-w-[160px] truncate text-xs sm:table-cell">
                      {f.alias}
                    </TableCell>
                    <TableCell className="pr-4 text-xs tabular-nums">
                      {fmtDate(f.created_at, false)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
      <section id="graph" aria-labelledby="graph-h" className="mt-8 scroll-mt-20">
        <h2 id="graph-h" className="mb-3 text-lg font-semibold">
          Neighbourhood (2 hops)
        </h2>
        <Graph start={`identity:${identityId}`} />
      </section>
    </>
  );
}
