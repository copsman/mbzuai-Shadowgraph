# ADR-002: Every edge stores the evidence that created it

**Status:** accepted · **Requirement:** US-3

**Decision.** `edges.evidence` is JSON `{fields: [{file_id, field, value}], detail}` written by the pure link rules
in `packages/core/src/links.ts`. The UI's edge panel shows it, and it is the **only** input to explanations.

**Consequences.** Findings are verifiable ("leads to verify, not conclusions"); explanations can be checked
automatically against the evidence (`groundingCheck`). Storage grows modestly (JSONB, ~200 bytes per edge).

**Alternatives considered.**
- *Recompute evidence on demand* from the two endpoints' metadata when a link is shown (rejected: the rule that made
  the link, e.g. a 10-minute window or a duplicate hash, would have to be re-run in the web app, and the shown
  evidence could drift from what created the link).
- *Store only the rule name* (rejected: "same author" without the values cannot be checked by a person, and the
  grounding check would have nothing to compare a generated explanation against).
- *A separate `edge_evidence` table* (rejected: always read together with the edge, so a join for no benefit).
