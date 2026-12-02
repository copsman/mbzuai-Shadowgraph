import Link from "next/link";
import { fmtDate } from "@/lib/labels";

/** Chronological list of dated events (file creation dates of the leads). */
export function Timeline({
  events,
}: {
  events: { at: string; label: string; href?: string; note?: string }[];
}) {
  if (!events.length)
    return <p className="text-sm text-muted-foreground">No dated files among the leads.</p>;
  return (
    <ol className="relative space-y-3 border-l pl-4" aria-label="Timeline">
      {events.map((e, i) => (
        <li key={i} className="relative">
          <span
            className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-background bg-primary"
            aria-hidden
          />
          <p className="text-xs text-muted-foreground tabular-nums">{fmtDate(e.at)}</p>
          {e.href ? (
            <Link href={e.href} className="text-sm font-medium hover:underline">
              {e.label}
            </Link>
          ) : (
            <p className="text-sm font-medium">{e.label}</p>
          )}
          {e.note ? <p className="text-xs text-muted-foreground">{e.note}</p> : null}
        </li>
      ))}
    </ol>
  );
}
