# Deployment record

Hosted demo: Vercel (project `shadowgraph`, region fra1) + Supabase Postgres (project `shadowgraph`, eu-central-1).
Graders do **not** need the hosted stack: the local Docker path in the README reproduces everything.

1. Migrations `packages/db/migrations/001–006` applied to Supabase (`schema_migrations` records them).
   **Migration `007_app_role_least_privilege.sql` must be applied after 006** (as the owner, like the others): it
   narrows `sg_app` to the writes the web app makes. It is idempotent and does not touch the role's `LOGIN` or
   password. Afterwards `schema_migrations` lists it, and these two queries show the only writes `sg_app` has
   (INSERT on the seven tables named below; UPDATE on the twelve columns named below):
   ```sql
   select table_name, privilege_type from information_schema.role_table_grants
   where grantee = 'sg_app' and privilege_type <> 'SELECT' order by 1, 2;
   select table_name, column_name from information_schema.column_privileges
   where grantee = 'sg_app' and privilege_type = 'UPDATE' order by 1, 2;
   ```
2. Two login roles, passwords generated locally and never committed:
   - `sg_app` — the web server's role (migrations `006_app_role.sql` and `007_app_role_least_privilege.sql`): not
     the table owner and no `BYPASSRLS`, so row-level security applies to it. RLS is enabled on every table
     (migration 003), and the public REST roles `anon`/`authenticated` have no policies, so they see no rows.
     From migration 007 it has SELECT on every table and the five query views, and writes only what the web app
     writes:
     - INSERT on `ask_log`, `search_log`, `llm_calls`, `cases`, `identity_feedback`, `study_events`,
       `sus_responses`, with USAGE on those tables' id sequences;
     - UPDATE of `identity_feedback (verdict, user_ref, note, created_at)`,
       `study_events (started_at, finished_at, answer, condition)`, `sus_responses (answers, score)` and
       `edges (explanation, explanation_source)` (the cached link explanation);
     - no DELETE and no TRUNCATE anywhere; the graph tables and `schema_migrations` are read-only.

     Each table has one `sg_app` policy: `for all` on the eight tables it writes, `for select` on the rest.
     `packages/db/test/rls.int.test.ts` checks these grants and runs every web write function as `sg_app`. The
     migrations create the role without `LOGIN`; on the hosted database it was given `LOGIN` and a generated
     password out of band (`alter role sg_app login password '…'`, run once with the password from `.data/`, never
     committed).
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
