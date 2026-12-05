---
name: deploy
description: Deploy Shadowgraph — apply SQL migrations to Supabase, keep roles and row-level security correct, seed data, set Vercel environment variables and verify production. Use when a PR adds a migration or env var, when production shows errors, or when preparing a release.
---

# Deploy (Vercel + Supabase)

The deployment record is `docs/deployment.md`. Production deploys automatically from `main`. The Vercel build
runs the unit tests before `next build` (`apps/web/vercel.json`).

**Supabase:**
- project `shadowgraph`, eu-central-1;
- app role `sg_app` (migration 006), which is not the owner, has no `BYPASSRLS` and has one RLS policy per table;
- model-SQL role `sg_readonly`, which has SELECT on the five views only, is read-only and has a 3 s timeout.

## Migrations

1. Add `packages/db/migrations/NNN_<name>.sql`. Never edit an applied migration. It must be idempotent
   (`if not exists`).
2. New tables:
   - `alter table … enable row level security;`
   - `create policy sg_app_all … to sg_app using (true) with check (true);`
   - grants to `sg_app`;
   - nothing for `anon`/`authenticated`.
   - `packages/db/test/rls.int.test.ts` fails if a table lacks RLS or its one `sg_app` policy.
3. Test locally (`pnpm db:migrate`, `pnpm test:integration`), then apply to Supabase with the Supabase MCP
   `apply_migration`, or `psql` with the session pooler as the owner. Check that `schema_migrations` lists it.
4. Run the Supabase security and performance advisors (`get_advisors`) and fix any new findings.
5. Load the skills `supabase` and `supabase-postgres-best-practices` for schema and RLS work.

## Environment variables

Vercel project `shadowgraph`, production and preview:

| Group | Variables |
|---|---|
| Database | `DATABASE_URL`, `DATABASE_URL_READONLY` (transaction pooler :6543) |
| Auth | `AUTH_MODE=password`, `AUTH_SECRET`, `AUTH_USERS` (login fails closed: only `AUTH_MODE=none` turns it off, so a preview without `AUTH_USERS` lets nobody in) |
| Models | `OPENAI_API_KEY`, `OPENAI_MODEL`, `JEV_API_KEY`, `JEV_MODEL`; optional `EDGE_EXPLANATIONS=llm` for GPT link explanations (default: template) |

Names only in docs; values never in git or chat.

## Verify after a deploy

- `GET /api/health` returns 200 with database ok.
- The merge commit's `Vercel` commit status is `success` (a green CI is not enough).
- Vercel runtime errors since the deploy are empty (MCP `get_runtime_errors`, `since` = the deploy time). Load
  every new page once first: a page can render and still log errors, as in #58.
- **Bundling rule:** Vercel ships each route as its own function with only the files traced for it.
  - A dependency that reads a file at import time (WASM, native binaries, data files) must be imported lazily,
    where it is used.
  - Add the file in `outputFileTracingIncludes` for exactly that route.
  - Check with `apps/web/.next/server/app/<route>.js.nft.json` after `pnpm build`.
  - Example: `libpg-query` is loaded in `validateSql` and traced only for `/api/ask`.
- Log in and click through the main flows; take screenshots for the record.
- Never use the production database for tests.
