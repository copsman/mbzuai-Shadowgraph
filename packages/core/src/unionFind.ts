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
