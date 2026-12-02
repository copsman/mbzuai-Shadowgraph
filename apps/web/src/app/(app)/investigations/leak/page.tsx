import { authorTarget } from "@sg/db";
import { PageHeader } from "@/components/PageHeader";
import { LeakTrace } from "@/components/scenarios/LeakTrace";
import type { Picked } from "@/components/scenarios/FilePicker";
import { db } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Trace a leaked document" };

/** `?file=<id>` (from a file page) opens the wizard with that file already chosen. */
async function initialFile(sp: Promise<{ file?: string }>): Promise<Picked | null> {
  const id = Number((await sp).file);
  if (!Number.isInteger(id) || id <= 0) return null;
  const f = await authorTarget(db(), id);
  return f ? { kind: "collection", file_id: f.id, label: f.title ?? f.file_name } : null;
}

export default async function LeakPage({
  searchParams,
}: {
  searchParams: Promise<{ file?: string }>;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Investigation"
        title="Trace a leaked document"
        description="Find where a leaked document came from and who handled it. Identical content is the strongest evidence; similar titles, the same names, the same work session and the same organization add to it."
      />
      <LeakTrace initial={await initialFile(searchParams)} />
    </>
  );
}
