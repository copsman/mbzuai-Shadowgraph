# ADR-008: Record/replay cache for every model call

**Status:** accepted · **Requirement:** US-11 (reproducibility)

**Decision.** Each call is keyed by `sha256(provider, model, prompt version, input)` and appended to JSONL under
`eval/cache/` (evaluation) or `data/cache/` (full pipeline, gzipped). Modes: `live`, `auto`, `replay`; in replay a
miss throws `CacheMissError` instead of silently calling the API.

**Consequences.** CI and graders reproduce every AI-derived number and the whole graph without API keys or cost.
A prompt or data change is detected immediately (this caught a data change when identity v2 altered answers).
Latency/cost are measured separately with live calls (`eval-latency.ts`).
