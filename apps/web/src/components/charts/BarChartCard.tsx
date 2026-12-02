"use client";

import { BarChart3, Table2 } from "lucide-react";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface BarDatum {
  label: string;
  value: number;
}

function ChartTooltip({
  active,
  payload,
  unit,
}: {
  active?: boolean;
  payload?: { payload: BarDatum }[];
  unit: string;
}) {
  const d = active ? payload?.[0]?.payload : undefined;
  if (!d) return null;
  return (
    <div className="rounded-md border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md">
      <p className="font-medium">{d.label}</p>
      <p className="tabular-nums text-muted-foreground">
        {d.value.toLocaleString("en-US")} {unit}
      </p>
    </div>
  );
}

/**
 * One measure per chart (single hue, no legend: the title names it), hover tooltips, and a table view of the same
 * numbers for screen readers, keyboard users and anyone who wants exact values.
 */
export function BarChartCard({
  title,
  description,
  data,
  unit = "files",
  orientation = "columns",
  height = 240,
  footnote,
  className,
}: {
  title: string;
  description?: string;
  data: BarDatum[];
  unit?: string;
  orientation?: "columns" | "rows";
  height?: number;
  footnote?: string;
  className?: string;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const rows = orientation === "rows";
  const tick = { fontSize: 11, fill: "var(--muted-foreground)" };
  return (
    <Card className={cn("gap-3 py-4", className)}>
      <CardHeader className="px-4">
        <CardTitle className="text-sm">{title}</CardTitle>
        {description ? <CardDescription className="text-xs">{description}</CardDescription> : null}
        <CardAction>
          <div role="group" aria-label={`${title}: view`} className="flex rounded-md border p-0.5">
            {(["chart", "table"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn(
                  "flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground",
                  view === v && "bg-muted text-foreground",
                )}
              >
                {v === "chart" ? (
                  <BarChart3 className="size-3.5" aria-hidden />
                ) : (
                  <Table2 className="size-3.5" aria-hidden />
                )}
                <span>{v === "chart" ? "Chart" : "Table"}</span>
              </button>
            ))}
          </div>
        </CardAction>
      </CardHeader>
      <CardContent className="px-4">
        {data.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No data yet.</p>
        ) : view === "table" ? (
          <div className="max-h-[260px] overflow-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">{title}</caption>
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-1.5 font-medium">
                    {rows ? "Group" : "Value"}
                  </th>
                  <th scope="col" className="py-1.5 text-right font-medium capitalize">
                    {unit}
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.map((d) => (
                  <tr key={d.label} className="border-b last:border-0">
                    <td className="py-1.5">{d.label}</td>
                    <td className="py-1.5 text-right tabular-nums">
                      {d.value.toLocaleString("en-US")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ height }} aria-hidden data-testid="bar-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                layout={rows ? "vertical" : "horizontal"}
                accessibilityLayer={false}
                margin={{ top: 4, right: 8, bottom: 0, left: rows ? 4 : -16 }}
                barCategoryGap={rows ? 6 : 2}
              >
                <CartesianGrid
                  strokeDasharray="0"
                  stroke="var(--border)"
                  vertical={rows}
                  horizontal={!rows}
                />
                {rows ? (
                  <>
                    <XAxis
                      type="number"
                      tick={tick}
                      axisLine={false}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="label"
                      tick={tick}
                      axisLine={false}
                      tickLine={false}
                      width={104}
                      interval={0}
                    />
                  </>
                ) : (
                  <>
                    <XAxis
                      dataKey="label"
                      tick={tick}
                      axisLine={false}
                      tickLine={false}
                      interval="preserveStartEnd"
                      minTickGap={12}
                    />
                    <YAxis tick={tick} axisLine={false} tickLine={false} allowDecimals={false} />
                  </>
                )}
                <Tooltip
                  cursor={{ fill: "var(--muted)", opacity: 0.6 }}
                  content={<ChartTooltip unit={unit} />}
                />
                <Bar
                  dataKey="value"
                  fill="var(--chart-1)"
                  radius={rows ? [0, 4, 4, 0] : [4, 4, 0, 0]}
                  maxBarSize={rows ? 16 : 28}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        {footnote ? <p className="mt-2 text-xs text-muted-foreground">{footnote}</p> : null}
      </CardContent>
    </Card>
  );
}
