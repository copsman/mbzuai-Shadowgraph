/** Statistics used by the evaluation scripts. All functions are pure and unit-tested. */

/** Wilson score interval for a binomial proportion. */
export function wilson(k: number, n: number, z = 1.96): { p: number; lo: number; hi: number } {
  if (n === 0) return { p: 0, lo: 0, hi: 0 };
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return { p, lo: Math.max(0, centre - half), hi: Math.min(1, centre + half) };
}

function logChoose(n: number, k: number): number {
  let s = 0;
  for (let i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i);
  return s;
}

/**
 * Exact two-sided McNemar test. b = cases only system A got right, c = cases only system B got right.
 */
export function mcnemarExact(b: number, c: number): number {
  const n = b + c;
  if (n === 0) return 1;
  const k = Math.min(b, c);
  let tail = 0;
  for (let i = 0; i <= k; i++) tail += Math.exp(logChoose(n, i) - n * Math.LN2);
  return Math.min(1, 2 * tail);
}

export function accuracy<T>(gold: T[], pred: T[]): number {
  if (gold.length !== pred.length) throw new Error("length mismatch");
  if (!gold.length) return 0;
  let ok = 0;
  gold.forEach((g, i) => (ok += g === pred[i] ? 1 : 0));
  return ok / gold.length;
}

export function confusion<T extends string>(
  gold: T[],
  pred: T[],
  labels: readonly T[],
): number[][] {
  const idx = new Map(labels.map((l, i) => [l, i]));
  const m = labels.map(() => labels.map(() => 0));
  gold.forEach((g, i) => {
    const r = idx.get(g);
    const c = idx.get(pred[i]!);
    if (r !== undefined && c !== undefined) m[r]![c]!++;
  });
  return m;
}

/** Macro-averaged F1 over the labels that occur in gold or predictions. */
export function macroF1<T extends string>(gold: T[], pred: T[], labels: readonly T[]): number {
  const used = labels.filter((l) => gold.includes(l) || pred.includes(l));
  if (!used.length) return 0;
  let sum = 0;
  for (const l of used) {
    let tp = 0,
      fp = 0,
      fn = 0;
    gold.forEach((g, i) => {
      const p = pred[i];
      if (p === l && g === l) tp++;
      else if (p === l) fp++;
      else if (g === l) fn++;
    });
    const prec = tp + fp ? tp / (tp + fp) : 0;
    const rec = tp + fn ? tp / (tp + fn) : 0;
    sum += prec + rec ? (2 * prec * rec) / (prec + rec) : 0;
  }
  return sum / used.length;
}

/** Cohen's kappa for two annotators over the same items. */
export function cohenKappa<T>(a: T[], b: T[]): number {
  if (a.length !== b.length || !a.length)
    throw new Error("need two equal-length, non-empty label lists");
  const n = a.length;
  const labels = [...new Set([...a, ...b])];
  const po = a.filter((x, i) => x === b[i]).length / n;
  let pe = 0;
  for (const l of labels)
    pe += (a.filter((x) => x === l).length / n) * (b.filter((x) => x === l).length / n);
  return pe === 1 ? 1 : (po - pe) / (1 - pe);
}

/** Expected calibration error with equal-width confidence bins. */
export function expectedCalibrationError(conf: number[], correct: boolean[], bins = 10) {
  const table: { lo: number; hi: number; n: number; conf: number; acc: number }[] = [];
  let ece = 0;
  for (let b = 0; b < bins; b++) {
    const lo = b / bins;
    const hi = (b + 1) / bins;
    const idx = conf
      .map((c, i) => [c, i] as const)
      .filter(([c]) => (b === 0 ? c >= lo : c > lo) && c <= hi);
    if (!idx.length) {
      table.push({ lo, hi, n: 0, conf: 0, acc: 0 });
      continue;
    }
    const mc = idx.reduce((s, [c]) => s + c, 0) / idx.length;
    const ma = idx.reduce((s, [, i]) => s + (correct[i] ? 1 : 0), 0) / idx.length;
    ece += (idx.length / conf.length) * Math.abs(mc - ma);
    table.push({ lo, hi, n: idx.length, conf: mc, acc: ma });
  }
  return { ece, bins: table };
}

export function percentile(xs: number[], q: number): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo]! + (s[hi]! - s[lo]!) * (pos - lo);
}

/** System Usability Scale score (0-100) from ten 1..5 responses. */
export function susScore(answers: number[]): number {
  if (answers.length !== 10 || answers.some((a) => a < 1 || a > 5 || !Number.isInteger(a)))
    throw new Error("SUS needs ten integer answers in 1..5");
  const sum = answers.reduce((s, a, i) => s + (i % 2 === 0 ? a - 1 : 5 - a), 0);
  return sum * 2.5;
}
