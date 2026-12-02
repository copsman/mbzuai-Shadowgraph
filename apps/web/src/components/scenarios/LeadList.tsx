import Link from "next/link";
import { cn } from "@/lib/utils";

export interface LeadView {
  key: string;
  label: string;
  href?: string;
  sublabel?: string | null;
  score: number;
  evidence: { kind: string; text: string; weight: number }[];
}

/** Ranked leads: score bar, why (evidence items), and a link to verify. */
export function LeadList({
  leads,
  empty,
  testId,
  max = 10,
}: {
  leads: LeadView[];
  empty: string;
  testId?: string;
  max?: number;
}) {
  if (!leads.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ol className="space-y-2" data-testid={testId}>
      {leads.slice(0, max).map((l, i) => (
        <li key={l.key} className="rounded-lg border p-3">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums">
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                {l.href ? (
                  <Link href={l.href} className="font-medium break-words hover:underline">
                    {l.label}
                  </Link>
                ) : (
                  <span className="font-medium break-words">{l.label}</span>
                )}
                <span
                  className="text-sm font-semibold tabular-nums"
                  aria-label={`score ${Math.round(l.score * 100)} of 100`}
                >
                  {Math.round(l.score * 100)}
                </span>
              </div>
              {l.sublabel ? <p className="text-xs text-muted-foreground">{l.sublabel}</p> : null}
              <span
                className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted"
                aria-hidden
              >
                <span
                  className={cn(
                    "block h-full rounded-full",
                    l.score >= 0.7 ? "bg-chart-4" : "bg-chart-1",
                  )}
                  style={{ width: `${Math.max(3, l.score * 100)}%` }}
                />
              </span>
              <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground" aria-label="Why">
                {l.evidence.slice(0, 4).map((e, j) => (
                  <li key={j} className="flex gap-1.5">
                    <span aria-hidden>•</span>
                    <span>{e.text}</span>
                  </li>
                ))}
                {l.evidence.length > 4 ? <li>+{l.evidence.length - 4} more</li> : null}
              </ul>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
