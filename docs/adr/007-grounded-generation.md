# ADR-007: Generated text must be grounded and checkable

**Status:** accepted · **Requirements:** US-3, US-8

**Decision.** LLM text (answer summaries, edge explanations) is generated only from data the user can see (rows or
edge evidence, no internal ids) and passes a deterministic check: every number and every quoted or capitalized
multi-word value must occur in the supporting data. Failing sentences are replaced by deterministic templates.

**Consequences.** Simple, explainable, testable (unit + property tests); it can over-reject paraphrases (the first
version mis-parsed text between two quoted values; fixed and covered by a regression test).
