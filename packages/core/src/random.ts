/** Seeded PRNG (mulberry32) so every evaluation sample is reproducible from its seed. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(xs: readonly T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/**
 * Stratified sample: allocates `n` across strata proportionally (at least `minPer` each when
 * possible), then fills any shortfall from the remaining items. Deterministic for a given seed.
 */
export function stratifiedSample<T>(
  items: readonly T[],
  strataOf: (t: T) => string,
  n: number,
  seed: number,
  minPer = 1,
): T[] {
  const rand = mulberry32(seed);
  const strata = new Map<string, T[]>();
  for (const it of items) strata.set(strataOf(it), [...(strata.get(strataOf(it)) ?? []), it]);
  const keys = [...strata.keys()].sort();
  const total = items.length;
  const picked: T[] = [];
  const rest: T[] = [];
  for (const k of keys) {
    const group = shuffle(strata.get(k)!, rand);
    const quota = Math.min(group.length, Math.max(minPer, Math.round((group.length / total) * n)));
    picked.push(...group.slice(0, quota));
    rest.push(...group.slice(quota));
  }
  const out = shuffle(picked, rand).slice(0, n);
  if (out.length < n) out.push(...shuffle(rest, rand).slice(0, n - out.length));
  return out;
}
