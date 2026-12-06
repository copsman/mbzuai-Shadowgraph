/**
 * Attainment of the pre-registered thresholds (eval/thresholds.json) by the measured metrics. Pure, so the committed
 * eval/results/targets.json can be checked against the committed metrics.json in a unit test.
 */
import type { Metrics } from "./regression";

export type Rule = { min?: number; max?: number; equals?: unknown; source: string };
export type Thresholds = Record<string, Rule | string>;
export type TargetRow = {
  metric: string;
  value: Metrics[string] | null;
  target: string;
  source: string;
  /** null while the metric has not been measured */
  met: boolean | null;
};

/** What a `*.beats_baseline` row means: a higher point estimate, not a significant difference. */
export const BEATS_NOTE =
  "`beats_baseline` means a higher accuracy (or top-1 rate) than the baseline on the same items (a point estimate); it is not a significance test. The exact McNemar p-values are in each result file (decisions.md, identity_confirm.md, attribution.md, leak.md).";

/** One row per threshold, in the order of eval/thresholds.json; `$`-keys and comment strings are skipped. */
export function targetRows(thresholds: Thresholds, metrics: Metrics): TargetRow[] {
  return Object.entries(thresholds)
    .filter((e): e is [string, Rule] => !e[0].startsWith("$") && typeof e[1] !== "string")
    .map(([key, rule]) => {
      const v = metrics[key];
      const met =
        v === undefined
          ? null
          : rule.min !== undefined
            ? Number(v) >= rule.min
            : rule.max !== undefined
              ? Number(v) <= rule.max
              : v === rule.equals;
      return {
        metric: key,
        value: v ?? null,
        target:
          rule.min !== undefined
            ? `>= ${rule.min}`
            : rule.max !== undefined
              ? `<= ${rule.max}`
              : `= ${String(rule.equals)}`,
        source: rule.source,
        met,
      };
    });
}

export function targetsMarkdown(rows: TargetRow[]): string {
  const status = (r: TargetRow) => (r.met === null ? "pending" : r.met ? "yes" : "**no**");
  return `# Pre-registered targets\n\n| Metric | Value | Target | Source | Met |\n|---|---|---|---|---|\n${rows.map((r) => `| ${r.metric} | ${r.value ?? "—"} | ${r.target} | ${r.source} | ${status(r)} |`).join("\n")}\n\n${BEATS_NOTE}\n`;
}
