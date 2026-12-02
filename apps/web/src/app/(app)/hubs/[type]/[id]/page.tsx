import Link from "next/link";
import { notFound } from "next/navigation";
import { hubProfile } from "@sg/db";
import Graph from "@/components/Graph";
import { OpenInGraph } from "@/components/OpenInGraph";
import { PageHeader } from "@/components/PageHeader";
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
import { fmtDate } from "@/lib/labels";
import { db } from "@/lib/server";

export const dynamic = "force-dynamic";

export default async function HubPage({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}) {
  const { type, id } = await params;
  if (type !== "software" && type !== "device") notFound();
  const d = await hubProfile(db(), type, Number(id));
  if (!d) notFound();
  const n = d.node as Record<string, unknown>;
  const title =
    type === "software" ? String(n.display_name) : `${String(n.make)} ${String(n.model)}`;
  return (
    <>
      <PageHeader
        eyebrow={type === "software" ? "Software" : "Camera / device"}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {title}
            {n.is_generic ? <Badge variant="outline">generic</Badge> : null}
          </span>
        }
        description={
          n.is_generic
            ? "Very common, so links through it are hidden by default: sharing it says little about a connection."
            : `Files made with this ${type === "software" ? "software" : "device"}.`
        }
        actions={<OpenInGraph node={`${type}:${id}`} />}
      />
      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-base" role="heading" aria-level={2}>
            Files
          </CardTitle>
          <CardDescription className="text-xs">
            {d.files.length > 200
              ? `Showing 200 of ${d.files.length.toLocaleString("en-US")}.`
              : `${d.files.length} files.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">File</TableHead>
                <TableHead>Author</TableHead>
                <TableHead className="hidden md:table-cell">Organization</TableHead>
                <TableHead className="pr-4">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {d.files.slice(0, 200).map((f) => (
                <TableRow key={f.id}>
                  <TableCell className="max-w-[320px] truncate pl-4">
                    <Link href={`/files/${f.id}`} className="font-medium hover:underline">
                      {f.title ?? f.file_name}
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-[200px] truncate">{f.author ?? "—"}</TableCell>
                  <TableCell className="hidden max-w-[200px] truncate md:table-cell">
                    {f.company ?? "—"}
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
      <section id="graph" aria-labelledby="graph-h" className="mt-8 scroll-mt-20">
        <h2 id="graph-h" className="mb-3 text-lg font-semibold">
          Neighbourhood (2 hops)
        </h2>
        <Graph start={`${type}:${id}`} />
      </section>
    </>
  );
}
