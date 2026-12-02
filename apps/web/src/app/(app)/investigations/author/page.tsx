import { authorTarget } from "@sg/db";
import { PageHeader } from "@/components/PageHeader";
import { AuthorFinder } from "@/components/scenarios/AuthorFinder";
import type { Picked } from "@/components/scenarios/FilePicker";
import { db } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Who wrote this?" };

/** `?file=<id>` (from a file page) opens the wizard with that file already chosen. */
async function initialFile(sp: Promise<{ file?: string }>): Promise<Picked | null> {
  const id = Number((await sp).file);
  if (!Number.isInteger(id) || id <= 0) return null;
  const f = await authorTarget(db(), id);
  return f ? { kind: "collection", file_id: f.id, label: f.title ?? f.file_name } : null;
}

export default async function AuthorPage({
  searchParams,
}: {
  searchParams: Promise<{ file?: string }>;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Investigation"
        title="Who wrote this?"
        description="For a document whose author is missing or generic, rank the people whose other files look most like it: same work session, same organization and software, similar titles."
      />
      <AuthorFinder initial={await initialFile(searchParams)} />
    </>
  );
}
