import { UserCheck } from "lucide-react";
import { reviewQueue } from "@sg/db";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { Pager } from "@/components/Pager";
import { ReviewQueue } from "@/components/ReviewQueue";
import { db } from "@/lib/server";
import { pageParam, readParams, type RawParams } from "@/lib/params";

export const dynamic = "force-dynamic";
export const metadata = { title: "Review merges" };
const PAGE = 20;

export default async function ReviewPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const page = pageParam(readParams(await searchParams).page);
  const q = await reviewQueue(db(), { limit: PAGE, offset: (page - 1) * PAGE });
  return (
    <>
      <PageHeader
        title="Review uncertain merges"
        description="The model could not decide whether these name values belong to the same person. Your decision is stored and the next identity run follows it; nothing else changes until then."
      />
      <p className="mb-3 text-sm text-muted-foreground" aria-live="polite">
        <span className="font-medium text-foreground tabular-nums">
          {q.total.toLocaleString("en-US")}
        </span>{" "}
        pairs waiting
        {q.items[0] ? ` · decided by ${q.items[0].source}` : ""}
      </p>
      {q.items.length === 0 ? (
        <EmptyState icon={UserCheck} title="Nothing to review">
          Every uncertain pair has a decision.
        </EmptyState>
      ) : (
        <>
          <ReviewQueue items={q.items} />
          <div className="mt-3 rounded-xl border">
            <Pager
              page={page}
              pages={Math.max(1, Math.ceil(q.total / PAGE))}
              href={(n) => `/people/review?page=${n}`}
            />
          </div>
        </>
      )}
    </>
  );
}
