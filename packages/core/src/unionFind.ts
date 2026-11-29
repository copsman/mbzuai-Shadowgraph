/** Disjoint-set forest with path compression and union by size. */
export class UnionFind<K> {
  private parent = new Map<K, K>();
  private size = new Map<K, number>();

  find(x: K): K {
    if (!this.parent.has(x)) {
      this.parent.set(x, x);
      this.size.set(x, 1);
      return x;
    }
    let root = x;
    while (this.parent.get(root) !== root) root = this.parent.get(root)!;
    let cur = x;
    while (cur !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }

  union(a: K, b: K): K {
    let ra = this.find(a);
    let rb = this.find(b);
    if (ra === rb) return ra;
    if (this.size.get(ra)! < this.size.get(rb)!) [ra, rb] = [rb, ra];
    this.parent.set(rb, ra);
    this.size.set(ra, this.size.get(ra)! + this.size.get(rb)!);
    return ra;
  }

  groups(): Map<K, K[]> {
    const out = new Map<K, K[]>();
    for (const k of this.parent.keys()) {
      const r = this.find(k);
      out.set(r, [...(out.get(r) ?? []), k]);
    }
    return out;
  }
}

/**
 * Greedy constrained clustering for identity resolution. Must-link pairs are merged in descending
 * score order; a merge is skipped when any pair across the two clusters has a cannot-link decision
 * (an explicit "different"). Plain union-find would chain jsmith~John Smith and jsmith~Jane Smith
 * into one identity even though John and Jane were judged different.
 */
export function constrainedClusters<K>(
  nodes: Iterable<K>,
  mustLink: { a: K; b: K; score: number }[],
  cannotLink: { a: K; b: K }[],
): { groups: Map<K, K[]>; skipped: number } {
  const uf = new UnionFind<K>();
  const members = new Map<K, Set<K>>();
  for (const n of nodes) {
    uf.find(n);
    members.set(n, new Set([n]));
  }
  const cannot = new Map<K, Set<K>>();
  for (const { a, b } of cannotLink) {
    cannot.set(a, (cannot.get(a) ?? new Set()).add(b));
    cannot.set(b, (cannot.get(b) ?? new Set()).add(a));
  }
  let skipped = 0;
  for (const { a, b } of [...mustLink].sort((x, y) => y.score - x.score)) {
    const ra = uf.find(a);
    const rb = uf.find(b);
    if (ra === rb) continue;
    const ma = members.get(ra) ?? new Set([ra]);
    const mb = members.get(rb) ?? new Set([rb]);
    let conflict = false;
    for (const x of ma) {
      const c = cannot.get(x);
      if (c && [...mb].some((y) => c.has(y))) {
        conflict = true;
        break;
      }
    }
    if (conflict) {
      skipped++;
      continue;
    }
    const root = uf.union(a, b);
    members.set(root, new Set([...ma, ...mb]));
  }
  return { groups: uf.groups(), skipped };
}
