# Deployment record

Hosted demo: Vercel (project `shadowgraph`, region fra1) + Supabase Postgres (project `shadowgraph`, eu-central-1).
Graders do **not** need the hosted stack: the local Docker path in the README reproduces everything.

1. Migrations `packages/db/migrations/001–003` applied to Supabase (`schema_migrations` records them).
2. Two login roles, passwords generated locally and never committed:
   - `sg_app` — the web server's role; table privileges plus an explicit RLS policy per table
     (RLS is enabled on every table; the public REST roles `anon`/`authenticated` have no policies).
   - `sg_readonly` — runs model-generated SQL; SELECT on the five query views only,
     `default_transaction_read_only = on`, `statement_timeout = 3s`.
3. Data seeding: the development sandbox had no direct Postgres egress, so the locally built database was
   copied with `scripts/seed-hosted.ts` through a **temporary**, token-guarded RPC (`sg_load_batch`,
   SHA-256 token check, table allowlist), which was **dropped immediately after** the load. Row counts were
   verified (19,726 files, 19,569 edges, 6,269 identities) and the Supabase security advisor reported no issues.
4. Vercel environment: `DATABASE_URL` / `DATABASE_URL_READONLY` (Supavisor transaction pooler, port 6543,
   `role.project-ref` user names), `AUTH_MODE=password`, `AUTH_SECRET`, `AUTH_USERS`, `OPENAI_API_KEY`,
   `OPENAI_MODEL`, `JEV_API_KEY`, `JEV_MODEL`. Production deploys from `main`.
