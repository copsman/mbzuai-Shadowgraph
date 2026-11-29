# ADR-004: Identity resolution — blocking, judgments from Jev, decisions in code, constrained clustering

**Status:** accepted (v2 supersedes v1 in production) · **Requirement:** US-6

**Decision.**
1. *Blocking*: only names sharing a normalized family-name key are compared (2,916 candidate pairs instead of
   ~22 million).
2. *Judgments*: Jev answers a Score (different / unclear / same person) and Nouls (same family name? compatible
   given names?) per pair; all wording lives in `packages/ai/src/jev/questions.ts`.
3. *Decision in code*: a truth table with the TypeSafe skill's thresholds (≥0.7 yes, <0.3 no).
4. *Clustering*: "same" pairs are merged in descending probability; a merge is refused if any pair across the two
   clusters was judged "different" (cannot-link). Plain union-find chained `johnstond` into David, Jill and Bonnie
   Johnston.

**v2 (after error analysis of v1).** v1 merged logins with conflicting initials (davisb ~ wdavis). Following the
skill ("state facts your code already knows"; "arithmetic … belongs in code"), v2 adds code-parsed name facts to
the state, decides initial conflicts in code, and asks a companion Noul "are both values individual people?".
v2 was developed on a *new* held-out sample of 100 pairs (84% → 96% accuracy) and evaluated once on the test sample
(76.8% → 92.9%, McNemar p = 0.0009). v1 remains reported as the pre-registered result.
