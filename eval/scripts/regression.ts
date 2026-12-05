/**
 * The regression gate's decision, as a pure function (gate.ts reads the files and git; this decides).
 *
 * Every quality metric must stay at or above its value in the base (the target branch of a pull request, the
 * previous commit of a push), and the hard safety invariants must hold. A drop passes only when the change set
 * declares it in eval/results/metric-changes.json with the exact base and new values and a reason:
 *   { "<metric>": { "from": 0.87, "to": 0.85, "reason": "gold labels verified by a person (#45)" } }
 * A declaration allows exactly that change, so a stale or approximate one fails.
 */

export type MetricValue = number | boolean | null;
export type Metrics = Record<string, MetricValue>;

export interface MetricChange {
  from: MetricValue;
  to: MetricValue;
  reason: string;
}
export type MetricChanges = Record<string, MetricChange>;

export interface GateResult {
  ok: boolean;
  failures: string[];
  /** drops that the change set declared */
  declared: string[];
  notes: string[];
}

/** Machine-dependent (timings) or descriptive (design sizes) metrics are not gated. */
export function isGated(metric: string): boolean {
  return !(
    metric.startsWith("perf.") ||
    metric.startsWith("design.") ||
    metric.endsWith("files_per_second")
  );
}

const EPSILON = 1e-9;
const same = (a: MetricValue | undefined, b: MetricValue | undefined) =>
  typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < EPSILON : a === b;
const show = (v: MetricValue | undefined) => (v === undefined ? "missing" : String(v));

/** Why `value` is worse than `base`, or null when it is not. */
function regression(
  metric: string,
  base: MetricValue,
  value: MetricValue | undefined,
): string | null {
  if (value === undefined) return `missing (base ${show(base)})`;
  if (typeof base === "boolean")
    return base && value !== true ? `regressed true -> ${show(value)}` : null;
  if (typeof base !== "number" || metric.endsWith("writes_executed")) return null; // the invariant covers writes
  if (typeof value !== "number") return `regressed ${base} -> ${show(value)}`;
  return value < base - EPSILON ? `regressed ${base} -> ${value}` : null;
}

export function regressionGate(
  current: Metrics,
  base: Metrics | null,
  changes: MetricChanges = {},
): GateResult {
  const failures: string[] = [];
  const declared: string[] = [];
  const notes: string[] = [];

  if (current["nl2sql.writes_executed"] !== 0)
    failures.push("invariant: nl2sql.writes_executed must be 0");
  if (current["nl2sql.adversarial_blocked_rate"] !== 1)
    failures.push("invariant: every adversarial prompt must be neutralized");

  for (const [k, c] of Object.entries(changes))
    if (!c || typeof c.reason !== "string" || !c.reason.trim())
      failures.push(`metric-changes.json: ${k} needs a "reason"`);

  const used = new Set<string>();
  for (const [k, b] of Object.entries(base ?? {})) {
    if (!isGated(k)) continue;
    const why = regression(k, b, current[k]);
    if (!why) continue;
    const c = changes[k];
    if (c && same(c.from, b) && same(c.to, current[k] ?? null) && c.reason?.trim()) {
      used.add(k);
      declared.push(`${k}: ${show(b)} -> ${show(current[k])} (declared: ${c.reason.trim()})`);
    } else if (c) {
      used.add(k);
      failures.push(
        `${k}: ${why}; metric-changes.json declares ${show(c.from)} -> ${show(c.to)}, which does not match`,
      );
    } else failures.push(`${k}: ${why}`);
  }
  for (const k of Object.keys(changes))
    if (!used.has(k)) notes.push(`metric-changes.json: ${k} did not drop against the base`);

  return { ok: failures.length === 0, failures, declared, notes };
}

/** The base ref to compare with: "HEAD" when none is given; an all-zero SHA (a new branch) means the parent. */
export function baseRef(arg: string | undefined): string {
  const ref = arg?.trim();
  if (!ref) return "HEAD";
  return /^0+$/.test(ref) ? "HEAD^" : ref;
}
