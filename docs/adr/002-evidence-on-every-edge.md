# ADR-002: Every edge stores the evidence that created it

**Status:** accepted · **Requirement:** US-3

**Decision.** `edges.evidence` is JSON `{fields: [{file_id, field, value}], detail}` written by the pure link rules
in `packages/core/src/links.ts`. The UI's edge panel shows it, and it is the **only** input to explanations.

**Consequences.** Findings are verifiable ("leads to verify, not conclusions"); explanations can be checked
automatically against the evidence (`groundingCheck`). Storage grows modestly (JSONB, ~200 bytes per edge).
