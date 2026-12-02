/**
 * Lead ranking (US-18). Jev supplies one judgment per candidate ("how strongly do these facts connect this person to
 * the question?"); the decision — how judgment, connectedness and amount of evidence combine — is code.
 */
export const LEAD_WEIGHTS = { judgment: 0.6, connectedness: 0.25, evidence: 0.15 } as const;

export interface LeadCandidate {
  key: string;
  label: string;
  links: number;
  evidence: string[];
}
export interface RankedLead extends LeadCandidate {
  score: number;
  parts: { judgment: number | null; connectedness: number; evidence: number };
}

export function rankLeads(
  candidates: LeadCandidate[],
  judgments: Map<string, number> = new Map(),
): RankedLead[] {
  const maxLinks = Math.max(1, ...candidates.map((c) => c.links));
  const useJudgment = candidates.some((c) => judgments.has(c.key));
  const w = useJudgment
    ? LEAD_WEIGHTS
    : {
        judgment: 0,
        connectedness: LEAD_WEIGHTS.connectedness / (1 - LEAD_WEIGHTS.judgment),
        evidence: LEAD_WEIGHTS.evidence / (1 - LEAD_WEIGHTS.judgment),
      };
  return candidates
    .map((c) => {
      const judgment = useJudgment ? Math.min(1, Math.max(0, judgments.get(c.key) ?? 0)) : null;
      const connectedness = c.links / maxLinks;
      const evidence = Math.min(1, c.evidence.length / 5);
      const score =
        w.judgment * (judgment ?? 0) + w.connectedness * connectedness + w.evidence * evidence;
      return {
        ...c,
        score: Math.round(score * 1000) / 1000,
        parts: { judgment, connectedness, evidence },
      };
    })
    .sort((a, b) => b.score - a.score || b.links - a.links || a.label.localeCompare(b.label));
}
