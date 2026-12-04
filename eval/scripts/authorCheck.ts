/**
 * The author's blind spot-check of the AI pre-annotations (pure logic, no I/O).
 *
 * Two AI annotators label every item. Without a check, the gold labels are the items both agree on, and their
 * disagreements are left out. The author re-labels, without seeing the AI labels, a seeded random sample of the
 * agreed items plus every disagreement (eval/scripts/make_author_check.py). The checked gold is then:
 *   - the author's label wherever the author labelled the item (overriding the AI consensus if they differ),
 *   - the AI consensus for the other agreed items,
 *   - nothing for a disagreement the author did not decide (still excluded).
 * The share of sampled agreed items where the author matched the consensus estimates how often the AI consensus
 * is right on the items that were not checked.
 */
import { wilson } from "@sg/core";

export interface LabelRow {
  item_id: string;
  label: string;
}
export type GoldSource =
  "author-verified" | "ai-consensus-author-checked" | "provisional-ai-consensus";
export interface MergedGold {
  labels: Map<string, string>;
  source: GoldSource;
  /** disagreements still without a label */
  excluded: number;
  /** items whose label is the author's */
  checked: number;
}

export function mergeGold(a: LabelRow[], b: LabelRow[], checked: LabelRow[] | null): MergedGold {
  const bLabel = new Map(b.map((r) => [r.item_id, r.label]));
  const author = new Map((checked ?? []).map((r) => [r.item_id, r.label]));
  const labels = new Map<string, string>();
  let excluded = 0;
  for (const r of a) {
    const own = author.get(r.item_id);
    if (own !== undefined) labels.set(r.item_id, own);
    else if (bLabel.get(r.item_id) === r.label) labels.set(r.item_id, r.label);
    else excluded++;
  }
  const inSample = [...author.keys()].filter((id) => labels.has(id)).length;
  return {
    labels,
    source: checked && checked.length ? "ai-consensus-author-checked" : "provisional-ai-consensus",
    excluded,
    checked: inSample,
  };
}

export interface CheckSummary {
  /** sampled items both AI annotators agreed on */
  agreed: { n: number; author_agrees: number; rate: number; lo: number; hi: number };
  /** items the annotators disagreed on, as decided by the author */
  disagreements: {
    n: number;
    decided: number;
    matched_a: number;
    matched_b: number;
    matched_neither: number;
  };
  /** agreed items where the author's label differs from the AI consensus */
  changed: { item_id: string; ai: string; author: string }[];
}

export function summarizeCheck(a: LabelRow[], b: LabelRow[], checked: LabelRow[]): CheckSummary {
  const aLabel = new Map(a.map((r) => [r.item_id, r.label]));
  const bLabel = new Map(b.map((r) => [r.item_id, r.label]));
  let agreedN = 0;
  let agrees = 0;
  const changed: CheckSummary["changed"] = [];
  const dis = { n: 0, decided: 0, matched_a: 0, matched_b: 0, matched_neither: 0 };
  for (const r of a) if (bLabel.get(r.item_id) !== r.label) dis.n++;
  for (const c of [...checked].sort((x, y) => (x.item_id < y.item_id ? -1 : 1))) {
    const la = aLabel.get(c.item_id);
    const lb = bLabel.get(c.item_id);
    if (la === undefined || lb === undefined)
      throw new Error(`checked item ${c.item_id} is not in the annotations`);
    if (la === lb) {
      agreedN++;
      if (c.label === la) agrees++;
      else changed.push({ item_id: c.item_id, ai: la, author: c.label });
    } else {
      dis.decided++;
      if (c.label === la) dis.matched_a++;
      else if (c.label === lb) dis.matched_b++;
      else dis.matched_neither++;
    }
  }
  const ci = wilson(agrees, agreedN);
  return {
    agreed: {
      n: agreedN,
      author_agrees: agrees,
      rate: agreedN ? agrees / agreedN : 0,
      lo: ci.lo,
      hi: ci.hi,
    },
    disagreements: dis,
    changed,
  };
}
