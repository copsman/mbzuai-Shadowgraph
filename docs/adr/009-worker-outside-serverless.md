# ADR-009: Batch worker outside the web server; shared TypeScript packages

**Status:** accepted

**Decision.** Extraction, linking and model decisions run in a CLI (`apps/worker`, `sg`) that streams one Govdocs1
zip at a time and checkpoints per zip, and writes the graph (files, people, software, devices, identities, edges,
flags, identity decisions) as the database owner. The Next.js app reads every table but never rebuilds or deletes
anything; it writes only its own records: the search, Ask and model call logs (`search_log`, `ask_log`, `llm_calls`),
saved cases (`cases`), identity review verdicts (`identity_feedback`), user-study events and SUS answers
(`study_events`, `sus_responses`), and a link's cached explanation (`edges.explanation`, `edges.explanation_source`).
Both import the same packages (`@sg/core` pure logic, `@sg/db` schema/queries, `@sg/ai` models) — one codebase, one
set of types.

**Consequences.** No serverless timeouts; extraction runs at ~122 files/s; the web app stays stateless on Vercel.
The hosted database is seeded from the locally built one (`docs/deployment.md`). Migration
`007_app_role_least_privilege.sql` limits the web server's hosted role `sg_app` to exactly the writes above: SELECT on
every table, INSERT on the seven tables, UPDATE only on the columns the app sets, and no DELETE or TRUNCATE.
`packages/db/test/rls.int.test.ts` runs every web write function as `sg_app`, so a missing grant fails a test.

*Correction (after v1.3.1):* this ADR used to say the Next.js app "only reads", while migration 006 gave `sg_app`
INSERT, UPDATE and DELETE on every table; migration 007 narrows the grants to the writes listed above.

**Alternatives considered.**
- *Run the pipeline in Vercel functions or a queue* (rejected: extracting 19,726 files takes minutes and needs
  ExifTool and Perl, which exceed serverless time limits and bundle size).
- *A Python worker* next to the TypeScript app (rejected: two languages and duplicated types for the same tables;
  the shared `@sg/core` and `@sg/db` packages would be lost).
- *Database functions (PL/pgSQL) for linking* (rejected: the link rules are pure TypeScript with unit and property
  tests; in SQL they would be harder to test).
