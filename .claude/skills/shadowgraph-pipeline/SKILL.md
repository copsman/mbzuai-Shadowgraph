---
name: shadowgraph-pipeline
description: Run, debug or change the Shadowgraph batch pipeline (extract → load → link → identities → categorize) in apps/worker. Use when rebuilding the graph, adding a pipeline stage or CLI command, changing how metadata is mapped, or when counts in pipeline_runs look wrong.
---

# Shadowgraph pipeline

The worker CLI is `pnpm sg <command>` (`apps/worker/src/cli.ts`). Each stage writes a `pipeline_runs` row with
the git SHA, a configuration hash, counts and errors, and logs JSON lines through pino.

| Stage | Command | Code | Output |
|---|---|---|---|
| extract | `pnpm sg extract --zips .data/zips --threads 0-19` | `commands/extract.ts`, `mapTags.ts` | `data/metadata/*.jsonl` (ExifTool via exiftool-vendored) |
| profile | `pnpm sg profile --in data/metadata.jsonl.gz` | `commands/profile.ts` | `data/profile.json` |
| load | `pnpm sg load [--in data/metadata.jsonl.gz]` | `commands/load.ts` | `files` (19,726 rows) |
| link | `pnpm sg link` | `commands/link.ts` + `@sg/core` links/generic/inconsistency | hubs, `edges` with evidence, `flags` |
| identities | `AI_CACHE_MODE=replay pnpm sg identities --model jev-v2` | `commands/decide.ts`, `@sg/core` identity + unionFind | `identity_decisions`, `identities` |
| categorize | `AI_CACHE_MODE=replay pnpm sg categorize --model jev` | `commands/decide.ts` | `files.category*` |
| sample | `pnpm sg sample` | `commands/sample.ts` | seeded evaluation samples (never re-draw the test samples) |

## Rules

- Dates come only from embedded metadata, never from filesystem times. Store a SHA-256 for every file.
- Stages are idempotent: re-running one replaces its own output and nothing else.
- Keep logic pure in `packages/core`. The worker only does I/O and orchestration.
- Model calls go through `createModels()` (`packages/ai/src/factory.ts`) and the replay cache. In CI
  (`AI_CACHE_MODE=replay`) a new model input fails the run until you record it with `AI_CACHE_MODE=auto` and API
  keys.
- The database must use C.UTF-8 collation (Compose and CI set it), or the evaluation replay will differ.

## Checks after a change

1. `pnpm check`
2. `pnpm test:integration`: runs the worker on `fixtures/` with real ExifTool and Postgres.
3. Rebuild the graph and run `AI_CACHE_MODE=replay pnpm eval:all --skip-perf && pnpm eval:gate`, then
   `git diff eval/results/metrics.json`. Any change must be explained in the PR.
4. Add tests (the `testing` skill): a unit test for the new pure logic and an integration test for the new
   SQL/stage behaviour.
