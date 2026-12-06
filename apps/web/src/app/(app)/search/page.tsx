import Link from "next/link";
import { SearchX } from "lucide-react";
import { CATEGORIES } from "@sg/core";
import { collectionStats, logSearch, searchFiles } from "@sg/db";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { Pager } from "@/components/Pager";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FLAG_INFO, fmtDate, humanize, noun } from "@/lib/labels";
import { YEAR_MAX, YEAR_MIN, yearRange, yearRangeText } from "@/lib/searchFilters";
import { db, requestContext } from "@/lib/server";
import { pageParam, readParams, type RawParams } from "@/lib/params";

export const dynamic = "force-dynamic";
export const metadata = { title: "Search files" };

type SP = Promise<RawParams>;
const PAGE = 50;

export default async function SearchPage({ searchParams }: { searchParams: SP }) {
  const sp = readParams(await searchParams);
  const { user, log } = await requestContext();
  const page = pageParam(sp.page);
  const params = {
    q: sp.q,
    category: sp.category || undefined,
    fileType: sp.type || undefined,
    hasAuthor: sp.author === "1",
    ...yearRange(sp.from, sp.to),
    limit: PAGE,
    offset: (page - 1) * PAGE,
  };
  const t0 = Date.now();
  const [stats, result] = await Promise.all([collectionStats(db()), searchFiles(db(), params)]);
  const latency = Date.now() - t0;
  if (sp.q || sp.category || sp.type || params.createdFrom || params.createdTo) {
    logSearch(db(), {
      user_ref: user,
      query: sp.q ?? "",
      filters: {
        category: params.category,
        type: params.fileType,
        author: params.hasAuthor,
        from: params.createdFrom,
        to: params.createdTo,
      },
      result_count: result.total,
      latency_ms: latency,
    }).catch((err) => log.warn({ err }, "search log failed"));
  }
  const qs = (p: number) =>
    new URLSearchParams({
      ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v) as [string, string][]),
      page: String(p),
    }).toString();
  const pages = Math.max(1, Math.ceil(result.total / PAGE));
  const filtered = Boolean(sp.q || sp.category || sp.type || sp.author || sp.from || sp.to);
  const anyFlagged = result.items.some((f) => f.date_flag);
  const dateFlag = FLAG_INFO.date_after_collection!;

  return (
    <>
      <PageHeader
        title="Search files"
        description="Search titles, authors, editors, organizations, software and file names. Open a file to see its metadata and everything it connects to."
      />
      <Card className="mb-4 py-4">
        <CardContent className="px-4">
          <form method="get" role="search" className="grid gap-3">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_180px] md:items-end">
              <div className="grid gap-1.5">
                <Label htmlFor="q">Search text</Label>
                <Input
                  id="q"
                  name="q"
                  type="search"
                  placeholder="e.g. water quality, Smith, Acrobat…"
                  defaultValue={sp.q ?? ""}
                  autoComplete="off"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="category">Category</Label>
                <NativeSelect id="category" name="category" defaultValue={sp.category ?? ""}>
                  <option value="">Any category</option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {humanize(c)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="type">File type</Label>
                <NativeSelect id="type" name="type" defaultValue={sp.type ?? ""}>
                  <option value="">Any type</option>
                  {stats.types.map((t) => (
                    <option key={t.file_type} value={t.file_type}>
                      {t.file_type} ({t.n.toLocaleString("en-US")})
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              {/* a year range so a count from Ask can be checked by hand (#63) */}
              <div className="grid gap-1.5">
                <Label htmlFor="from">Created from (year)</Label>
                <Input
                  id="from"
                  name="from"
                  type="number"
                  inputMode="numeric"
                  min={YEAR_MIN}
                  max={YEAR_MAX}
                  placeholder="e.g. 2004"
                  defaultValue={sp.from ?? ""}
                  className="w-32"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="to">Created to (year)</Label>
                <Input
                  id="to"
                  name="to"
                  type="number"
                  inputMode="numeric"
                  min={YEAR_MIN}
                  max={YEAR_MAX}
                  placeholder="e.g. 2006"
                  defaultValue={sp.to ?? ""}
                  className="w-32"
                />
              </div>
              <label className="flex h-9 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="author"
                  value="1"
                  defaultChecked={sp.author === "1"}
                  className="size-4 accent-[var(--primary)]"
                />
                Has an author
              </label>
              <div className="flex gap-2">
                <Button type="submit">Search</Button>
                {filtered ? (
                  <Button asChild variant="ghost">
                    <Link href="/search">Clear</Link>
                  </Button>
                ) : null}
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      <p className="mb-3 text-sm text-muted-foreground" aria-live="polite">
        <span className="font-medium text-foreground tabular-nums">
          {result.total.toLocaleString("en-US")}
        </span>{" "}
        {noun(result.total, "file")}
        {yearRangeText(params)} · {latency} ms
      </p>

      {result.items.length === 0 ? (
        <EmptyState icon={SearchX} title="No files match">
          Try fewer words, another spelling, or clear the filters.
        </EmptyState>
      ) : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>File</TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Author</TableHead>
                <TableHead className="hidden lg:table-cell">Organization</TableHead>
                <TableHead className="hidden xl:table-cell">Software</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Category</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.items.map((f) => (
                <TableRow key={f.id}>
                  <TableCell className="max-w-[220px]">
                    <Link
                      href={`/files/${f.id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {f.file_name}
                    </Link>
                    <div className="text-xs text-muted-foreground">{f.file_type}</div>
                  </TableCell>
                  <TableCell className="max-w-[320px] truncate whitespace-normal">
                    {/* the title opens the file too: simulated users clicked it (#62) */}
                    {f.title ? (
                      <Link href={`/files/${f.id}`} className="hover:underline">
                        {f.title}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {f.author ? (
                      f.author_identity_id ? (
                        <Link href={`/people/${f.author_identity_id}`} className="hover:underline">
                          {f.author}
                        </Link>
                      ) : (
                        f.author
                      )
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden max-w-[200px] truncate lg:table-cell">
                    {f.company ?? <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="hidden max-w-[200px] truncate text-xs xl:table-cell">
                    {f.software ?? "—"}
                  </TableCell>
                  <TableCell className="text-xs tabular-nums">
                    {fmtDate(f.created_at, false)}
                    {f.date_flag ? (
                      <Badge variant="outline" className="mt-1 block w-fit border-amber-600/60">
                        {dateFlag.label}
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    {f.category ? <Badge variant="secondary">{humanize(f.category)}</Badge> : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {anyFlagged ? (
            <p className="border-t px-4 py-2 text-xs text-muted-foreground">
              <b>{dateFlag.label}:</b> {dateFlag.description} These files are listed after the
              others.
            </p>
          ) : null}
          <Pager page={page} pages={pages} href={(n) => `/search?${qs(n)}`} />
        </Card>
      )}
    </>
  );
}
