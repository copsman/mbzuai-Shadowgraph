# ADR-005: One DecisionModel interface for Jev, GPT and rule baselines

**Status:** accepted · **Requirement:** US-6, US-7

**Decision.** `DecisionModel { samePerson(input), categorize(input) }` (`packages/ai/src/types.ts`) is implemented by
`JevModel`, `GptDecisionModel` (structured JSON output) and `RuleBaseline`, created by `createModels()` with the
cache, configuration and call log injected.

**Consequences.** The evaluation compares all systems on identical inputs with one harness; swapping the
production model is a configuration change (`sg identities --model`). Jev is the default (proposal), GPT the
documented fallback.
