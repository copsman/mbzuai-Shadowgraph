# ADR-004: Identity resolution — blocking, judgments from Jev, decisions in code, constrained clustering

**Status:** accepted (v2 supersedes v1 in production) · **Requirement:** US-6

**Context.** The same person appears as "jsmith", "John Smith" and "Smith, J."; files must link to one
identity, and a wrong merge joins two people's files.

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
v2 was developed on a *new* development sample of 100 pairs, disjoint from the test sample (84% → 96% accuracy), and
then scored once on the test sample (76.0% → 92.0% on the author-verified labels, McNemar p = 0.0009 against v1).
v1's errors on that test sample motivated v2, so v2's test result is optimistic, and 92.0% is one point above
always answering "different" (9 of 100 pairs are the same person); on F1 for "same", v2 reaches 0.67 against 0.57
for the rule baseline. A fresh post-hoc sample of 100 pairs, drawn and labelled afterwards (AI-consensus labels),
gives v2 93.0% against 87.0% for the baseline (F1 0.74 against 0.48; McNemar p = 0.11; `docs/evaluation.md`). v1 remains reported as the
pre-registered result.

**Alternatives considered.**
- *Plain union-find over "same" pairs* (rejected: chains merges; it joined `johnstond` with David, Jill and Bonnie
  Johnston).
- *Rules only* (kept as the baseline: it gives only 0 or 1, so no pair can go to the review queue, and its F1 for
  "same" is lower: 0.57 against 0.67 on the test sample, 0.48 against 0.74 on the fresh sample).
- *A generative model deciding merges* (GPT is evaluated through the same interface, ADR-005; its answers are text
  without calibrated probabilities, so the code thresholds could not be applied the same way).
- *Compare every pair* (rejected: about 22 million pairs instead of 2,916).
