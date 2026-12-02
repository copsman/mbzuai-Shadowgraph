---
name: testing
description: Write the tests every Shadowgraph feature or fix must include — Vitest unit and fast-check property tests, Postgres integration tests, React component tests, Playwright end-to-end tests with axe accessibility checks. Use whenever adding or changing behaviour; CI rejects feat/fix pull requests that change code without tests.
---

# Testing in Shadowgraph

**Rule:** every `feat`/`fix` change includes tests. The Conventions CI check and the `pre-push` hook
(`scripts/repo/check-local.ts`) reject a feat/fix branch that changes source files without test files. A bug
fix adds a regression test that fails before the fix. Builds run only after the tests pass: `pnpm build`, the
Vercel build and CI all run the tests first.

## Which test, where

| Layer | Location | Runner | Command |
|---|---|---|---|
| Pure logic (`@sg/core`, AI decision rules, validators) | `packages/*/test/*.test.ts` | Vitest + fast-check | `pnpm test` |
| Worker / SQL / migrations / read-only role | `packages/*/test/*.int.test.ts`, `apps/worker/test/*.int.test.ts` | Vitest + real Postgres (`TEST_DATABASE_URL`) | `pnpm test:integration` |
| AI adapters | `packages/ai/test/*.test.ts` with recorded responses or a fake client | Vitest | `pnpm test` |
| React components and hooks | `apps/web/test/**/*.test.tsx` | Vitest + Testing Library + jsdom | `pnpm test` |
| User flows | `tests/e2e/*.spec.ts` | Playwright (production build) + `@axe-core/playwright` | `pnpm build && pnpm e2e` |
| Repo tooling | `scripts/repo/*.test.ts` | Vitest | `pnpm test` |

## Good tests here

- **Unit:**
  - Test behaviour through the public function, one assertion idea per test.
  - Use `it.each` tables for rules.
  - Test threshold boundaries.
- **Property tests (fast-check):** use them for invariants such as symmetry of identity pairs, idempotent
  normalisation, union-find transitivity, edge counts bounded by hub degree, and that grounding never accepts
  a number absent from the rows.
- **Integration:**
  - Create the schema with the real migrations.
  - Insert only the rows the test needs.
  - Assert on the SQL result, not on implementation details.
  - Clean up in `afterAll`.
- **Components:**
  - Query by role and label (`getByRole('button', { name: … })`), not by CSS class.
  - Cover the empty, loading and error states.
  - Mock `fetch` at the boundary.
- **e2e:**
  - Log in with the e2e user (`e2e` / `e2e-password`, set in `playwright.config.ts`).
  - Use stable data from the committed graph.
  - Use `data-testid` only when no accessible name exists.
  - Run an axe scan on every new page:
    `expect((await new AxeBuilder({ page }).analyze()).violations.filter(v => ['serious','critical'].includes(v.impact!))).toEqual([])`.
  - Tests that need live model calls `test.skip` without keys. Prefer replay-backed paths so CI covers them.
- **No flaky waits:** use `await expect(locator).toBeVisible()`, never `waitForTimeout`.
- Coverage gate: ≥80% lines on `packages/core` and `packages/ai` (`pnpm coverage`).

## Before you push

```bash
pnpm check                  # lint + format + typecheck + unit/component tests
pnpm test:integration       # if SQL, migrations or the worker changed
pnpm build && pnpm e2e      # if the UI changed (kill stale next-server first)
```
