# ADR-007: Generated text must be grounded and checkable

**Status:** accepted · **Requirements:** US-3, US-8

**Decision.** LLM text (answer summaries, edge explanations) is generated only from data the user can see (rows or
edge evidence, no internal ids) and passes a deterministic check: every number and every quoted or capitalized
multi-word value must occur in the supporting data. Failing sentences are replaced by deterministic templates.

**Consequences.** Simple, explainable, testable (unit + property tests); it can over-reject paraphrases (the first
version mis-parsed text between two quoted values; fixed and covered by a regression test).

**Alternatives considered.**
- *Templates only, no LLM* (kept as the fallback; AI raters preferred the template for edge explanations, so the app
  shows it by default, and the LLM text is optional).
- *An LLM judge* that asks a second model whether the text is supported (rejected: not deterministic, adds cost and
  latency, and would itself need evaluation).
- *Show unchecked LLM text with a warning* (rejected: analysts would act on invented values).
