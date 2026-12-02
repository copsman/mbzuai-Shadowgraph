---
name: jev-questions
description: Write or change TypeSafe Jev questions (Score, Choice, Noul) used by Shadowgraph for identity resolution, categorization, the Ask screen, lead ranking or any new AI judgment. Use together with the third-party typesafe-ai skill whenever wording, thresholds, prompt versions or the DecisionModel interface change.
---

# Jev questions in Shadowgraph

Load the `typesafe-ai` skill as well: it is the vendor's craft guide. This skill covers the project rules.

## Where things live

- **Wording:** only in `packages/ai/src/jev/questions.ts`. It holds `samePersonQuestions(V2)`,
  `categoryQuestions`, `nlScreenQuestions`, `COLLECTION_NOTE`, and `JEV_PROMPT_VERSION` (sp-v1, sp-v2, cat-v1,
  screen-v1).
- **Calls and decision logic:** `packages/ai/src/jev/adapter.ts`, e.g. `decideIdentityV2` and
  `decideCategory`.
- **Interface:** `DecisionModel` (ADR-005), so Jev, GPT and rule baselines are interchangeable in evaluations.

## Rules (TypeSafe principles applied here)

1. Judgments come from Jev, decisions from code. Jev returns calibrated probabilities; code applies
   thresholds (0.7 = yes, 0.3 = no, otherwise review) and the truth tables.
2. State facts in code, not in the question. For example, name facts (same surname, initial conflict) are
   computed by code and passed as state.
3. Use a companion Noul when "none of these" or "cannot tell" is possible.
4. "Select instead of generate": ask a Choice question over candidates that code produced (e.g. re-ranking the
   top-5 authors).
5. **Any wording change bumps the matching `JEV_PROMPT_VERSION`.** Cache keys include it, so old recordings
   stay valid for the old version.

## Workflow for a new or changed question

1. Write the question in `questions.ts`, add or bump its version, and call it from the adapter.
2. Write unit tests with a fake client in `packages/ai/test`: request shape and the decision rule at threshold
   boundaries (0.29/0.3/0.31, 0.69/0.7/0.71).
3. Tune **only on development samples** (e.g. `eval/data/samples/name_pairs_dev.json`, via
   `pnpm eval:identity-dev`). Never tune on the test sample.
4. Record responses: `NODE_USE_ENV_PROXY=1 AI_CACHE_MODE=auto JEV_API_KEY=… pnpm eval:<name>`. Commit the new
   files under `eval/cache/` and `data/cache/`.
5. Run in replay to confirm (`AI_CACHE_MODE=replay pnpm eval:all --skip-perf && pnpm eval:gate`), then report
   the result. Results for a new version are post-hoc relative to the pre-registered thresholds.
