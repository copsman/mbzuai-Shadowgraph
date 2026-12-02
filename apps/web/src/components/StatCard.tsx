import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export function formatCount(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return n.toLocaleString("en-US");
}

/** KPI tile: a big number, what it counts, and an optional hint. */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: number | string | null | undefined;
  hint?: string;
  icon?: LucideIcon;
}) {
  return (
    <Card className="gap-0 py-4">
      <CardContent className="flex items-start justify-between gap-3 px-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
            {typeof value === "number" || value === null || value === undefined
              ? formatCount(value as number)
              : value}
          </p>
          {hint ? (
            <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{hint}</p>
          ) : null}
        </div>
        {Icon ? (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground">
            <Icon className="size-4" aria-hidden />
          </span>
        ) : null}
      </CardContent>
    </Card>
  );
}
