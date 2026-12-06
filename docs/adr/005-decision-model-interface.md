# ADR-005: One DecisionModel interface for Jev, GPT and rule baselines

**Status:** accepted · **Requirement:** US-6, US-7

**Decision.** `DecisionModel { samePerson(input), categorize(input) }` (`packages/ai/src/types.ts`) is implemented by
`JevModel`, `GptDecisionModel` (structured JSON output) and `RuleBaseline`, created by `createModels()` with the
cache, configuration and call log injected.

**Consequences.** The evaluation compares all systems on identical inputs with one harness; swapping the
production model is a configuration change (`sg identities --model`). Jev is the default (proposal), GPT the
documented fallback.

**Alternatives considered.**
- *Call each model directly* where a decision is needed (rejected: three code paths for identities and three for
  categories, and the evaluation could not guarantee identical inputs).
- *A generic `judge(prompt)` interface* returning text (rejected: loses the typed answers and calibrated
  probabilities that thresholds in code depend on; every caller would parse text).
- *Rules only, no model* (kept as `RuleBaseline` and evaluated: it matches Jev on identity accuracy, so a rules-first
  hybrid remains the main alternative; Jev stays the default for its probabilities, review queue and one-question
  extensibility; see the report §2 and §3).
