import Link from "next/link";
import { UserX } from "lucide-react";
import { listIdentities } from "@sg/db";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { Pager } from "@/components/Pager";
import { Badge } from "@/components/ui/badge";
import { UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { db } from "@/lib/server";
import { noun } from "@/lib/labels";
import { pageParam, readParams, type RawParams } from "@/lib/params";

export const dynamic = "force-dynamic";
export const metadata = { title: "People" };
const PAGE = 50;

export default async function PeoplePage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const sp = readParams(await searchParams);
  const page = pageParam(sp.page);
  const includeGeneric = sp.generic === "1";
  const r = await listIdentities(db(), {
    q: sp.q,
    includeGeneric,
    limit: PAGE,
    offset: (page - 1) * PAGE,
  });
  const pages = Math.max(1, Math.ceil(r.total / PAGE));
  const qs = (p: number) =>
    new URLSearchParams({
      ...(sp.q ? { q: sp.q } : {}),
      ...(includeGeneric ? { generic: "1" } : {}),
      page: String(p),
    }).toString();
  return (
    <>
      <PageHeader
        title="People"
        description="Every person behind the files. Spellings such as “jsmith”, “J. Smith” and “Smith, John” are merged into one identity by identity resolution."
        actions={
          <Button asChild variant="outline">
            <Link href="/people/review">
              <UserCheck className="size-4" aria-hidden /> Review uncertain merges
            </Link>
          </Button>
        }
      />
      <Card className="mb-4 py-4">
        <CardContent className="px-4">
          <form method="get" role="search" className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="grid flex-1 gap-1.5">
              <Label htmlFor="people-q">Name or spelling</Label>
              <Input
                id="people-q"
                name="q"
                type="search"
                placeholder="e.g. Smith"
                defaultValue={sp.q ?? ""}
                autoComplete="off"
              />
            </div>
            <label className="flex h-9 items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="generic"
                value="1"
                defaultChecked={includeGeneric}
                className="size-4 accent-[var(--primary)]"
              />
              Include generic names
            </label>
            <Button type="submit">Find people</Button>
          </form>
        </CardContent>
      </Card>
      <p className="mb-3 text-sm text-muted-foreground" aria-live="polite">
        <span className="font-medium text-foreground tabular-nums">
          {r.total.toLocaleString("en-US")}
        </span>{" "}
        {noun(r.total, "person", "people")}
      </p>
      {r.items.length === 0 ? (
        <EmptyState icon={UserX} title="Nobody matches">
          Try part of a surname, or include generic names.
        </EmptyState>
      ) : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Person</TableHead>
                <TableHead>Spellings</TableHead>
                <TableHead className="pr-4 text-right">Files</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.items.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="pl-4">
                    <Link
                      href={`/people/${p.id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {p.display_name}
                    </Link>
                    {p.generic ? (
                      <Badge variant="outline" className="ml-2">
                        generic
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell className="max-w-[420px] truncate text-xs text-muted-foreground">
                    {p.variants.slice(0, 5).join(" · ")}
                    {p.variants.length > 5 ? ` · +${p.variants.length - 5}` : ""}
                  </TableCell>
                  <TableCell className="pr-4 text-right tabular-nums">
                    {p.file_count.toLocaleString("en-US")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager page={page} pages={pages} href={(n) => `/people?${qs(n)}`} />
        </Card>
      )}
    </>
  );
}
