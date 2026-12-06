# AGENTS.md — instructions for AI coding agents

This file is for AI coding agents (Claude Code, Codex, Copilot, Cursor, Gemini, Devin, …) working in this
repository. People should read [`CONTRIBUTING.md`](CONTRIBUTING.md); the rules are the same. When you start a
session, also read [`docs/HANDOVER.md`](docs/HANDOVER.md) for the current state and open work.

**Shadowgraph** finds hidden connections between files from their metadata. A batch worker extracts metadata
from 19,726 Govdocs1 files, links files to people, software and devices, and resolves name variants into
identities. AI judgments come from TypeSafe Jev; SQL and prose come from OpenAI GPT. A Next.js app lets
analysts search, explore a link graph, run investigation scenarios and ask plain-English questions. **Every
link states the metadata fields that created it.**

## 1. Golden rules

1. **Never push to `main`.** Work on a branch named `<agent>/<type>/<topic>` (§4), open a pull request, wait
   for CI, then merge.
2. **Every feature or fix ships with tests:** backend tests, plus frontend tests for UI changes (§5). CI fails a
   `feat`/`fix` PR without them, and the `pre-push` hook runs the checks before anything leaves your machine.
   Never use `--no-verify`.
3. **Run `pnpm check` before every commit.** Run `pnpm test:integration` when you touch SQL or the worker, and
   `pnpm e2e` when you touch the UI.
4. **Judgments come from the model, decisions from code.** Model question wording lives in one module, prompts
   carry versions, thresholds live in code, and every model call is cached and logged (§6).
5. **Integrity:**
   - Never fabricate data, labels or results.
   - AI-made labels are disclosed and verified by a person.
   - Simulated users are always labelled *simulated*.
   - Thresholds are committed before results.
   - See §7.
6. **No secrets in git.** Use `.env` and `.data/` (both ignored). Never print secret values in logs, PRs or
   chat.
7. **Small, reviewable PRs.** One feature per PR, linked to its issue (`Closes #n`). Update docs, `CHANGELOG.md`
   and the traceability table when behaviour changes.
8. **Ask the person** before anything irreversible or outward-facing: deleting data, force-pushing, changing
   production settings, posting comments, publishing.

## 2. Repository map

```
apps/worker      CLI `sg` (extract → load → link → identities → categorize); commands in src/commands/
apps/web         Next.js 15 App Router: pages in src/app, API routes in src/app/api, components in src/components
packages/core    pure logic, no I/O: links, identity blocking, clustering, flags, stats, scenarios, study scoring
packages/db      SQL migrations (migrations/NNN_*.sql), typed queries (src/queries.ts), read-only executor, logger
packages/ai      Jev + OpenAI adapters, question wording (src/jev/questions.ts), NL-to-SQL (src/nl2sql/*),
                 explanations, record/replay cache (src/cache.ts), call log
eval/            thresholds.json (pre-registered), data/ (samples, annotations, gold), scripts/, results/, cache/
scripts/repo     repository tooling (branch/title/tests rules, kanban board, releases) — has unit tests
tests/e2e        Playwright end-to-end tests
docs/            requirements, ADRs (docs/adr), architecture, evaluation, traceability, deployment, HANDOVER
.claude/skills   agent skills (project + third-party); .agents/skills links to the same folder
```

## 3. Setup and commands

| Task | Command |
|---|---|
| Install (also enables the git hooks) | `corepack enable && pnpm install --frozen-lockfile` |
| Database (PostgreSQL 16 on :54329, C.UTF-8) | `docker compose up -d && pnpm db:migrate` |
| Rebuild the graph, no API keys | `pnpm sg load && pnpm sg link && AI_CACHE_MODE=replay pnpm sg identities && AI_CACHE_MODE=replay pnpm sg categorize` |
| Read-only role password | `pnpm sg db:readonly-password` |
| All fast checks (pre-push runs this) | `pnpm check` = lint + format + typecheck + unit tests |
| Integration tests (real Postgres + ExifTool) | `pnpm test:integration` |
| Coverage gate (≥80% lines on core + ai) | `pnpm coverage` |
| Web app | `pnpm dev` or `pnpm build && pnpm start` (build runs the tests first) |
| End-to-end tests | `pnpm build && pnpm e2e` |
| Replay every evaluation | `AI_CACHE_MODE=replay pnpm eval:all && pnpm eval:gate` |
| Fix formatting | `pnpm format:fix` |

### Sandbox notes (cloud agents)

- Node's built-in `fetch` ignores `HTTPS_PROXY`. Run live model calls with `NODE_USE_ENV_PROXY=1`.
- Without Docker, start a local PostgreSQL 16 cluster on port 54329 with `--locale=C.UTF-8`. Other collations
  change `ORDER BY` results and break byte-identical replay.
- After `pnpm build`, kill old `next-server` processes before starting the server again. A stale server keeps
  serving the old build: `pkill -f next-server`.
- GitHub: use `gh api` (REST). GraphQL and Projects v2 may be unavailable to agent tokens.

## 4. Branches, commits and pull requests

**Branch names say who created the branch.** An agent's branch starts with the agent's name, so a person looking
at branches, PRs, the board or the release notes can tell agent work from human work at a glance.

| Who | Pattern | Example |
|---|---|---|
| AI agent | `<agent>/<type>/<topic>` | `claude/feat/link-analysis-workspace` |
| Person | `<type>/<topic>` or `<github-user>/<type>/<topic>` | `feat/arabic-ui` |

- `<agent>` ∈ `claude, codex, copilot, cursor, gemini, devin`.
- `<type>` ∈ `feat, fix, docs, chore, refactor, test, eval, ci, perf, release`.
- `<topic>` is kebab-case.
- If your tool gives you a random branch name (e.g. `claude/sleepy-shannon-u9hevb`), create a properly named
  branch before committing.
- The rule is enforced by `scripts/repo/conventions.ts`, through the `pre-push` hook and the **Conventions** CI
  check. That check also labels the PR `author:agent` + `agent:<name>`.
- **Commits and PR titles** are Conventional Commits, e.g. `feat(graph): path finding`. Keep your tool's
  `Co-Authored-By:` trailer on agent commits.
- **PR body** follows `.github/pull_request_template.md`: summary, `Closes #n`, the tests you added, the
  evaluation impact, and author disclosure.
- **Merging:**
  - Run `pnpm repo:merge-ready <pr>` and merge only when it prints **READY**. It checks the GitHub check runs
    (**CI / test**, **Conventions / conventions**), the commit statuses, where the **Vercel deployment**
    reports, **and** that the PR is open with no merge conflicts.
  - A green CI with a failed Vercel deployment is not ready. Two PRs were once merged that way, and production
    kept the old build.
  - Fix failures; never skip or disable a test to get green.
  - Merge with a merge commit.
  - Keep the branch.
- **Releases:**
  - Add `docs/releases/vX.Y.Z.md` in a `<agent>/release/vX.Y.Z` PR.
  - The release workflow tags the merge commit and publishes the GitHub release.
  - Skill: `release-and-adr`.

## 5. Tests are mandatory (Definition of Done)

A change is done only when **all** of these hold:

- [ ] **Backend tests:** Vitest unit tests for pure logic (`packages/*/test/*.test.ts`), property tests with
  `fast-check` for invariants, and integration tests against real Postgres for SQL (`*.int.test.ts`).
- [ ] **Frontend tests:** component tests (`apps/web/test/**/*.test.tsx`, Testing Library + jsdom) for
  components with logic. Add or extend a Playwright e2e flow (`tests/e2e/*.spec.ts`) for every user-visible
  feature, including an axe accessibility scan for new pages.
- [ ] **Bug fixes** include a regression test that fails without the fix.
- [ ] `pnpm check` is green. `pnpm test:integration` is green if you touched SQL or the worker; `pnpm e2e` is
  green if you touched the UI.
- [ ] The coverage gate holds (≥80% lines on `packages/core` and `packages/ai`).
- [ ] No evaluation regression: `pnpm eval:gate`, with `eval/results/metrics.json` unchanged or explained.
- [ ] Docs are updated: README or user docs, `CHANGELOG.md` (Unreleased), `docs/traceability.md` for new
  requirements, and an ADR for a significant design decision.

Builds never run before tests:
- `pnpm build` runs `pnpm test` first.
- The Vercel build command runs the tests first.
- CI builds the web app and runs e2e only after every other step has passed.

How to write the tests: the `testing` skill.

## 6. Code and AI conventions

- **TypeScript strict** everywhere; `zod` at I/O boundaries (API routes, env, model output).
- **Logic placement:** pure logic goes in `@sg/core` (no I/O, fully unit-tested); application SQL lives only in
  `packages/db` (parameterised, never string-concatenated user input). The one exception is evaluation code:
  `eval/scripts` may run its own read-only measurement queries (e.g. gold SQL in `eval-nl2sql.ts`, timings in
  `eval-perf.ts`), never writes, so a benchmark cannot change the code path it measures.
- **Logging and records:** structured logs via `pino` (`packages/db/src/logger.ts`), and every pipeline stage
  writes a `pipeline_runs` row.
- **Jev (TypeSafe):**
  - Judgments come from Jev; decisions happen in code.
  - Question wording lives only in `packages/ai/src/jev/questions.ts`.
  - Bump `JEV_PROMPT_VERSION` whenever wording changes; thresholds and weights stay in code.
  - Skill: `jev-questions`; third-party skill: `typesafe-ai`.
- **OpenAI:** versioned prompts (`*_PROMPT_VERSION`), structured output via JSON schema, and prose checked by
  `groundingCheck` before it is shown.
- **Cache:** every model call goes through the record/replay cache (`AI_CACHE_MODE=live|auto|replay`). After
  changing a prompt, re-record with keys (`auto`) and commit the cache files. CI runs in `replay`, so a cache
  miss fails it.
- **Model-generated SQL** passes the AST allowlist validator and runs as `sg_readonly` in a read-only
  transaction. Never widen either without an ADR. Skill: `nl2sql-safety`.
- **UI:**
  - Accessible first: keyboard, focus-visible, contrast in both themes, `prefers-reduced-motion`.
  - Consult `modern-web-guidance` before writing UI patterns.
  - Skill: `ui-components`.

## 7. Evaluation and research integrity (non-negotiable)

- `eval/thresholds.json` was committed before any result existed. Do not edit it to make a result pass.
  Metrics for new features are reported as **post-hoc**.
- Keep the development/test split: tune only on `*_dev` samples; the test samples stay untouched.
- **AI pre-annotation:**
  - Two independent AI annotators label, a person verifies.
  - Reports say so, and give the agreement (κ) and the person's correction rate.
  - Never present AI labels as human labels. Skill: `ai-assisted-annotation`.
- **Simulated users** (agent personas) are labelled simulated, stored under `eval/data/simulated/`, and never
  merged with real user-study data. Skill: `simulated-users`.
- Report failures and misses as plainly as successes, e.g. the pre-registered identity target that v1 missed.

## 8. Security and data

- **Secrets:** `.env` holds local settings; `.data/secrets.env` holds generated passwords (both git-ignored).
  Hosted secrets live in Vercel and Supabase.
- The hosted app requires login, and every table has RLS. Do not add public routes without auth.
- Data is public (Govdocs1) and only metadata is stored. Raw files are never committed.
- A dropped file in the investigation scenarios is read **in the browser only**, never uploaded.

## 9. Skills

Skills live in `.claude/skills/<name>/SKILL.md` (`.agents/skills` points to the same folder). Load the matching
skill before starting a task.

| Project skill | Use when |
|---|---|
| `shadowgraph-pipeline` | running or changing extract → load → link → identities → categorize |
| `add-link-rule` | adding a new kind of edge between files and hubs |
| `jev-questions` | writing or changing a TypeSafe Jev question, threshold or prompt version |
| `nl2sql-safety` | touching Ask / NL-to-SQL, the schema card, validator or read-only role |
| `testing` | writing backend, frontend or e2e tests (required for every feature) |
| `run-evaluations` | running, adding or reporting an evaluation; regression gate |
| `ai-assisted-annotation` | creating evaluation labels with AI annotators and human verification |
| `simulated-users` | running agent personas against the UI (labelled simulated) |
| `ui-components` | building or changing UI (shadcn/ui, Tailwind, theming, accessibility) |
| `investigation-scenario` | adding or changing an investigation playbook (leak trace, …) |
| `deploy` | Supabase migrations, seeding, Vercel environment and production checks |
| `git-workflow` | branches, commits, PRs, CI, merging (agent branch prefix rule) |
| `release-and-adr` | cutting a release, writing release notes, recording an ADR |

Third-party skills are pinned in `skills-lock.json`; their sources and the reason for each are in
[`docs/agent-skills.md`](docs/agent-skills.md):

| Skill | From |
|---|---|
| `modern-web-guidance` | GoogleChrome |
| `typesafe-ai` | TypeSafe |
| `shadcn` | shadcn/ui |
| `vercel-react-best-practices`, `vercel-react-view-transitions`, `web-design-guidelines` | Vercel |
| `supabase`, `supabase-postgres-best-practices` | Supabase |
| `playwright-cli` | Microsoft (Playwright) |
| `vitest` | Anthony Fu (Vitest core team) |
| `openai-docs` | OpenAI |

## 10. Where to go next

- [`docs/HANDOVER.md`](docs/HANDOVER.md): current state, open items, pitfalls, first 30 minutes.
- [`docs/architecture.md`](docs/architecture.md) and [`docs/adr/`](docs/adr): design and decisions.
- [`docs/evaluation.md`](docs/evaluation.md): evaluation method and label provenance.
- [`docs/agentic-development.md`](docs/agentic-development.md): how agents were used on this project and what
  went wrong.
- The **📋 Roadmap & Kanban** issue (label `board`): what is planned, in progress and done.
