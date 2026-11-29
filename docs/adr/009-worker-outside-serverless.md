# ADR-009: Batch worker outside the web server; shared TypeScript packages

**Status:** accepted

**Decision.** Extraction, linking and model decisions run in a CLI (`apps/worker`, `sg`) that streams one Govdocs1
zip at a time and checkpoints per zip; the Next.js app only reads. Both import the same packages
(`@sg/core` pure logic, `@sg/db` schema/queries, `@sg/ai` models) — one codebase, one set of types.

**Consequences.** No serverless timeouts; extraction runs at ~122 files/s; the web app stays stateless on Vercel.
The hosted database is seeded from the locally built one (`docs/deployment.md`).
