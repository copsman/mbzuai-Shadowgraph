import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, Clock, FileSearch, Link2, UserSearch } from "lucide-react";
import { fileDetail } from "@sg/db";
import { EvidenceChips } from "@/components/EvidenceChips";
import { GenericBadge } from "@/components/GenericBadge";
import Graph from "@/components/Graph";
import { OpenInGraph } from "@/components/OpenInGraph";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FLAG_INFO, flagLabel, fmtDate, humanize, linkLabel, modelLabel } from "@/lib/labels";
import { hubHref, metadataLinks } from "@/lib/metadataLinks";
import { db } from "@/lib/server";

export const dynamic = "force-dynamic";

const FIELDS: [string, string][] = [
  ["file_type", "Type"],
  ["title", "Title"],
  ["subject", "Subject"],
  ["author", "Author"],
  ["last_modified_by", "Last modified by"],
  ["company", "Organization"],
  ["software", "Software (normalized)"],
  ["creator_tool", "Creator tool"],
  ["producer", "Producer"],
  ["camera_make", "Camera make"],
  ["camera_model", "Camera model"],
  ["page_count", "Pages"],
  ["revision", "Revision"],
  ["created_at", "Created (embedded)"],
  ["modified_at", "Modified (embedded)"],
  ["size_bytes", "Size (bytes)"],
  ["sha256", "SHA-256"],
  ["category", "Category"],
  ["source_path", "Source"],
];

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: `File ${(await params).id}` };
}

export default async function FilePage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const d = await fileDetail(db(), id);
  if (!d) notFound();
  const f = d.file as Record<string, unknown>;
  const hrefFor = hubHref;
  // names in the Metadata block link like the ones in Connections (#62)
  const fieldLinks = metadataLinks(f, d.connections);

  return (
    <>
      <PageHeader
        eyebrow={`${String(f.file_type ?? "File")} · ${String(f.source_path)}`}
        title={String(f.title ?? f.file_name)}
        description={f.title ? String(f.file_name) : undefined}
        actions={
          <div className="flex flex-wrap gap-2">
            <OpenInGraph node={`file:${id}`} />
            {/* start an investigation from the file at hand (found missing by simulated users, #62) */}
            <Button asChild variant="outline" size="sm">
              <Link href={`/investigations/leak?file=${id}`}>
                <FileSearch className="size-4" aria-hidden /> Trace as a leak
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={`/investigations/author?file=${id}`}>
                <UserSearch className="size-4" aria-hidden /> Who wrote this?
              </Link>
            </Button>
          </div>
        }
      />
      {d.flags.length ? (
        <div role="note" className="mb-4 flex flex-wrap gap-2">
          {d.flags.map((fl) => (
            <span
              key={String(fl.rule)}
              title={FLAG_INFO[String(fl.rule)]?.description}
              className="inline-flex items-center gap-1.5 rounded-md bg-warning px-2 py-1 text-xs font-medium text-warning-foreground"
            >
              <AlertTriangle className="size-3.5" aria-hidden />
              {flagLabel(String(fl.rule))}
            </span>
          ))}
        </div>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base" role="heading" aria-level={2}>
              Metadata
            </CardTitle>
            <CardDescription className="text-xs">
              Read from inside the file; dates are never file-system times.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-4">
            <dl className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              {FIELDS.filter(([k]) => f[k] !== null && f[k] !== undefined).map(([k, label]) => (
                <div key={k} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd
                    className={
                      k === "sha256" || k === "source_path"
                        ? "font-mono text-xs break-all"
                        : "break-words"
                    }
                  >
                    {k.endsWith("_at") ? (
                      fmtDate(f[k])
                    ) : k === "category" ? (
                      <>
                        {humanize(String(f[k]))}{" "}
                        <span className="text-xs text-muted-foreground">
                          (decided by{" "}
                          <Link href="/help#models" className="underline-offset-2 hover:underline">
                            {modelLabel(f.category_source)}
                          </Link>
                          , confidence {Number(f.category_confidence ?? 0).toFixed(2)})
                        </span>
                      </>
                    ) : fieldLinks[k] ? (
                      <Link
                        href={fieldLinks[k]}
                        className="font-medium text-primary hover:underline"
                      >
                        {String(f[k])}
                      </Link>
                    ) : (
                      String(f[k])
                    )}
                  </dd>
                </div>
              ))}
            </dl>
            {!f.extract_ok ? (
              <p className="mt-3 rounded-md bg-warning px-3 py-2 text-xs text-warning-foreground">
                Extraction failed: {String(f.extract_error)}
              </p>
            ) : null}
          </CardContent>
        </Card>
        <div className="flex min-w-0 flex-col gap-4">
          {d.session.length ? (
            <Card className="gap-3 py-4" data-testid="session">
              <CardHeader className="px-4">
                <CardTitle
                  className="flex items-center gap-2 text-base"
                  role="heading"
                  aria-level={2}
                >
                  <Clock className="size-4 text-muted-foreground" aria-hidden />
                  Same work session ({d.session.length + 1} files)
                </CardTitle>
                <CardDescription className="text-xs">
                  Files created within 10 minutes of each other, in a chain, on the same device or
                  software.
                </CardDescription>
              </CardHeader>
              <CardContent className="px-4">
                <ol className="flex flex-wrap gap-2 text-sm">
                  {d.session.map((x) => (
                    <li key={x.id} className="rounded-md border px-2 py-1">
                      <Link href={`/files/${x.id}`} className="font-medium hover:underline">
                        {x.file_name}
                      </Link>{" "}
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {fmtDate(x.created_at)}
                      </span>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          ) : null}
          <Card className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle
                className="flex items-center gap-2 text-base"
                role="heading"
                aria-level={2}
              >
                <Link2 className="size-4 text-muted-foreground" aria-hidden />
                Connections
              </CardTitle>
              <CardDescription className="text-xs">
                Each link lists the metadata fields that created it.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0">
              {d.connections.length === 0 ? (
                <p className="px-4 text-sm text-muted-foreground">
                  No links: this file shares no non-generic metadata.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">Link</TableHead>
                      <TableHead>To</TableHead>
                      <TableHead className="pr-4">Evidence</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.connections.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="pl-4 align-top">
                          <div className="flex flex-wrap gap-1">
                            <Badge variant="secondary">{linkLabel(c.rule)}</Badge>
                            {c.generic ? <GenericBadge /> : null}
                          </div>
                        </TableCell>
                        <TableCell className="max-w-[220px] align-top whitespace-normal">
                          <Link
                            href={hrefFor(c.other_type, c.other_id)}
                            className="font-medium hover:underline"
                          >
                            {c.label ?? `${c.other_type} ${c.other_id}`}
                          </Link>
                          <div className="text-xs text-muted-foreground capitalize">
                            {c.other_type}
                          </div>
                        </TableCell>
                        <TableCell className="pr-4 align-top whitespace-normal">
                          <EvidenceChips evidence={c.evidence} max={4} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      <section id="graph" aria-labelledby="graph-h" className="mt-8 scroll-mt-20">
        <h2 id="graph-h" className="mb-3 text-lg font-semibold">
          Neighbourhood (2 hops)
        </h2>
        <Graph start={`file:${id}`} />
      </section>
    </>
  );
}
