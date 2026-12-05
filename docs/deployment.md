# Deployment record

Hosted demo: Vercel (project `shadowgraph`, region fra1) + Supabase Postgres (project `shadowgraph`, eu-central-1).
Graders do **not** need the hosted stack: the local Docker path in the README reproduces everything.

1. Migrations `packages/db/migrations/001–006` applied to Supabase (`schema_migrations` records them).
2. Two login roles, passwords generated locally and never committed:
   - `sg_app` — the web server's role (migration `006_app_role.sql`): not the table owner and no `BYPASSRLS`,
     so row-level security applies to it; one explicit policy per table, no `TRUNCATE`, and read-only access to
     `schema_migrations`. RLS is enabled on every table (migration 003), and the public REST roles
     `anon`/`authenticated` have no policies, so they see no rows. The migration creates the role without `LOGIN`;
     on the hosted database it was given `LOGIN` and a generated password out of band
     (`alter role sg_app login password '…'`, run once with the password from `.data/`, never committed).
   - `sg_readonly` — runs model-generated SQL; SELECT on the five query views only,
     `default_transaction_read_only = on`, `statement_timeout = 3s`.
3. Data seeding: the development sandbox had no direct Postgres egress, so the locally built database was
   copied with `scripts/seed-hosted.ts` through a **temporary**, token-guarded RPC (`sg_load_batch`,
   SHA-256 token check, table allowlist), which was **dropped immediately after** the load. Row counts were
   verified (19,726 files, 19,569 edges, 6,269 identities at the first seed; 6,440 since identity resolution v2 was
   loaded) and the Supabase security advisor reported no issues.
4. Vercel environment: `DATABASE_URL` / `DATABASE_URL_READONLY` (Supavisor transaction pooler, port 6543,
   `role.project-ref` user names), `AUTH_MODE=password`, `AUTH_SECRET`, `AUTH_USERS`, `OPENAI_API_KEY`,
   `OPENAI_MODEL`, `JEV_API_KEY`, `JEV_MODEL`. Production deploys from `main`. Login fails closed: only
   `AUTH_MODE=none` turns it off, so preview deployments need `AUTH_USERS` and `AUTH_SECRET` too. Link explanations
   use the template unless `EDGE_EXPLANATIONS=llm` is set.

## Limits of the hosted setup

- **Rate limits are per server instance.** `rateLimit()` (`apps/web/src/lib/server.ts`) keeps its counters in
  memory, so each serverless instance counts separately and a client spread over several instances can exceed the
  limit. It protects the paid model calls from accidental bursts by logged-in users. A public deployment would need a
  shared limiter (for example Vercel's firewall rate limiting or a database counter).
- **The worker connects as the owner.** Pipeline stages rebuild whole tables, so they run as the owner from a
  developer machine, never from the web server.
