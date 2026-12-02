/**
 * Human verdicts from the identity review queue override the model for the pair they cover:
 * "same" becomes a must-link applied before every model link (score 1.01), "different" a cannot-link.
 */
export interface ModelPairDecision<K> {
  a: K;
  b: K;
  decision: "same" | "review" | "different";
  p_same: number;
}
export interface HumanVerdict<K> {
  a: K;
  b: K;
  verdict: "same" | "different";
}

export function constraintsWithFeedback<K>(
  model: ModelPairDecision<K>[],
  human: HumanVerdict<K>[],
) {
  const pairKey = (a: K, b: K) => [String(a), String(b)].sort().join("\u0000");
  const verdicts = new Map(human.map((h) => [pairKey(h.a, h.b), h.verdict]));
  const mustLink: { a: K; b: K; score: number }[] = [];
  const cannotLink: { a: K; b: K }[] = [];
  let overridden = 0;
  for (const m of model) {
    const v = verdicts.get(pairKey(m.a, m.b));
    if (v && v !== m.decision) overridden++;
    const decision = v ?? m.decision;
    if (decision === "same") mustLink.push({ a: m.a, b: m.b, score: v ? 1.01 : m.p_same });
    else if (decision === "different") cannotLink.push({ a: m.a, b: m.b });
  }
  const seen = new Set(model.map((m) => pairKey(m.a, m.b)));
  for (const h of human) {
    if (seen.has(pairKey(h.a, h.b))) continue;
    if (h.verdict === "same") mustLink.push({ a: h.a, b: h.b, score: 1.01 });
    else cannotLink.push({ a: h.a, b: h.b });
  }
  return { mustLink, cannotLink, overridden, applied: human.length };
}
