# Handover for AI agents (and people)

Read this, then [`AGENTS.md`](../AGENTS.md). Together they are everything you need to continue the project
without the chat history of earlier sessions. Keep this file current: update it in the PR that changes
something listed here.

_Last updated: 6 Dec 2026, at release v1.3.5, the submission version._

## 1. State in one minute

- **v1.3.5** is released and deployed at https://shadowgraph-blond.vercel.app (login required). It is the version
  the final report describes. Since v1.3.4 (#100), the seventh blind grading's fixes: server pages read a repeated
  query key safely and accept only whole page numbers, "Explain this graph" has its own rate-limit key, the report's
  time-link wording, and README commands (one `eval:targets` line, `eval-latency`, `DB_POOL_MAX`, the migrate step
  without Docker).

  v1.3.4, since v1.3.3 (#98): a fifth study participant and the sixth blind grading's small fixes: ADR-001's statement about
  edge writes, alternatives in ADRs 003/004/006, the report's list spacing and two wordings, README notes, and three
  unused UI components removed.

  v1.3.3, since v1.3.2 (#96):
  - the top bar has one search entry point, the "Search or jump to…" palette button; the file-only box is gone;
  - the NL-to-SQL validator knows every table, and a test ties its list to the migrations;
  - the fifth blind grading's clarity fixes in the report, README, ADRs and AGENTS.md;
  - a blind sheet for the author to check the explanation ratings (`eval/labeling/explanations.xlsx`).

  v1.3.2, since v1.3.1, the fourth blind grading's fixes:
  - in the code (#93): `sg_app` writes only what the web app writes (migration 007), `/api/health` hides database
    errors, `sg extract --threads` is validated, and each read-only layer for generated SQL is tested on its own;
  - in the report and docs (#92, #94): the user study is described as it ran, Table 1 shows the post-hoc headline
    rows, ADR-011 records the investigation design, and stale values are regenerated and tested.

  v1.3.1, since v1.3.0:
  - the author's verified labels and a user study with 4 real participants (#87), a fifth added in v1.3.4;
  - the third blind grading's fixes:
    - in the code (#89): login fails closed, JSON route errors, keyless Ask answers its suggested questions, edge
      explanations use the template by default, and the regression gate compares with the base commit;
    - in the report (#88, #90): Figure 1 shows the system at run time, the claims are clearer, and the submitted
      copy has Appendix G with one-month credentials for full access.

  v1.3.0, since v1.2.0:
  - usability fixes found by simulated users: a path from two typed names (#65), search by creation year (#63),
    metadata names as links and jargon explained (#62), clue fields that show the file's own values (#66, first
    part);
  - the course report generated from the committed results (#28);
  - the answers to two blind grading passes: truthful docs, post-hoc rigor checks, identity v2 on a fresh sample,
    NL-to-SQL with held-out prompt examples (#85), zod at model output, transactional rebuilds, Ask tested end to
    end in CI, legible figures.

  Earlier releases:
  - v1.2.0: investigation playbooks, saved cases and post-hoc benchmarks;
  - v1.1.0: modern UI, link-analysis workspace with AI, agent tooling;
  - v1.0.0: the MVP.
- **Hosting:**
  - Vercel project `shadowgraph`, region fra1, deploys `main`.
  - Supabase project ref `vjthzcxnaobgonciolss`, eu-central-1; migrations 001–007 applied.
- **Data:** 19,726 Govdocs1 files (threads 000–019), 99.1% parsed, 19,569 edges, 6,440 identities (identity v2).
- **Version:** one version for the whole repository (`scripts/repo/versions.test.ts`). The CLI reads it from
  `package.json`, and the report names the release tag `v<version>` once it exists.
- **CI** (GitHub Actions) does everything with no API keys, using replay:
  - lint, format, typecheck, unit + coverage, integration;
  - rebuilds the full graph;
  - replays every evaluation and gates regressions;
  - builds the web app, then runs e2e with axe. The Ask tests replay `tests/e2e/cache`.
- **After every merge:**
  - check the merge commit's Vercel status;
  - smoke-test production;
  - read `get_runtime_errors` (skill `deploy`).

  #58 was found this way.
- **Evidence status, stated the same way in the README, docs and report:**
  - the link, name-pair and category labels were pre-annotated by two independent AI annotators and then verified
    item by item by the author (#45, closed); the explanation ratings and the fresh identity sample remain AI
    consensus;
  - a user study with 5 real participants ran (#46, closed); simulated users (AI personas) are reported separately
    and always labelled simulated.
- **Final report:** generated from the committed results (`pnpm report`, `pnpm report:check`; see §6.1). The main
  body fits in 4 pages.
- **Next:**
  - the author exports the submission copy to PDF in Word (#48);
  - **after 5 January 2027:** revoke the two API keys in Appendix G and change the `sg_app`, `sg_readonly`, grader
    and study passwords (§6.1);
  - the rest of #66 (it changes benchmark inputs) is in milestone "M5 Next (after submission)". Plan and status:
    the 📋 Roadmap & Kanban issue (label `board`).

## 2. Architecture in one page

```
Govdocs1 zips ─► sg extract (ExifTool) ─► metadata.jsonl.gz ─► sg load ─► files
                                                         sg link ─► persons/software/devices hubs + edges(evidence) + flags
                                     sg identities (blocking → Jev → truth table → constrained clustering) ─► identities
                                     sg categorize (Jev Choice + Noul) ─► files.category
Next.js app ─► packages/db queries (sg_app role, RLS) ─► search, file/person/hub pages, graph, scenarios
            └► Ask: Jev screen → GPT SQL → AST validator → sg_readonly (read-only, 3 s) → grounded summary
packages/ai: DecisionModel (Jev | GPT | baseline), record/replay cache, call log
eval/: pre-registered thresholds → samples → AI pre-annotation (disclosed) → human verification → metrics gate
```

Decisions and their reasons: `docs/adr/001–011`. Diagram: `report/figures/architecture.png` (the report's Figure 1).
Details: `docs/architecture.md`.

## 3. First 30 minutes

1. Install and enable the hooks: `corepack enable && pnpm install --frozen-lockfile`. Then `cp .env.example
   .env`.
2. Database:
   - `docker compose up -d && pnpm db:migrate`.
   - No Docker in your sandbox? Use a PostgreSQL 16 cluster on :54329 created with `initdb --locale=C.UTF-8`.
3. Rebuild the graph with no API keys, in under a minute:

   ```bash
   pnpm sg load && pnpm sg link
   AI_CACHE_MODE=replay pnpm sg identities && AI_CACHE_MODE=replay pnpm sg categorize
   pnpm sg db:readonly-password
   ```

4. Prove you can reproduce everything:

   ```bash
   pnpm check && pnpm test:integration
   AI_CACHE_MODE=replay pnpm eval:all --skip-perf && pnpm eval:gate && git diff --exit-code eval/results/metrics.json
   pnpm build && pnpm e2e
   ```

5. Pick work from the board issue (label `board`). Branch as `<your-agent>/<type>/<topic>` (skill
   `git-workflow`). Load the skill for the area.

## 4. Where secrets live (names only — never copy values into git, PRs or chat)

| Where | Names |
|---|---|
| Local `.env` (git-ignored) | `DATABASE_URL`, `DATABASE_URL_READONLY`, `SG_READONLY_PASSWORD`, `AI_CACHE_MODE`, `JEV_API_KEY`, `OPENAI_API_KEY`, `AUTH_*` |
| `.data/secrets.env` (git-ignored, generated) | `SG_APP_PASSWORD`, `SG_READONLY_PASSWORD`, `AUTH_SECRET`, grader/study login passwords, `LOAD_TOKEN` |
| Vercel project env | `DATABASE_URL`, `DATABASE_URL_READONLY`, `AUTH_MODE`, `AUTH_SECRET`, `AUTH_USERS`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `JEV_API_KEY`, `JEV_MODEL`; optional, not secret: `EDGE_EXPLANATIONS` (unset = template) |
| Agent environment (cloud) | `JEV_API_KEY`, `OPENAI_API_KEY` |

Grader credentials are given in the final report (§4), not in the repository.

## 5. Open items

| Item | Issue | Who |
|---|---|---|
| Export the final report to PDF | #48 | 👤 author |
| Rest of #66: evidence wording, generic accounts in "Who wrote this", "blank in the copy" (changes benchmark inputs; after submission) | #66 | agent |
| Final report + final release | #28 | agent + author |
| Ideas for later (email headers, private models, Arabic UI, …) | #40–#44 | Icebox |

## 6. Evaluation status

| Metric | Result | Pre-registered target | |
|---|---|---|---|
| Extraction parse rate | 99.1% | ≥ 90% | ✅ |
| Link validity (100 links) | 88.0% | ≥ 80% | ✅ |
| Identity accuracy, Jev v1 (100 pairs) | 76.0% | ≥ 75% **and** beat baseline | ✅ / ❌ (baseline is better) |
| Identity, Jev v2 (post-hoc, built on a separate dev sample) | 92.0% (baseline 91.0%) | — | post-hoc |
| Category accuracy (200 files) | 71.0% | ≥ 75% | ❌ (every system 70–73%) |
| NL→SQL execution accuracy (30 questions) | 86.7% | ≥ 70% | ✅ |
| NL→SQL with held-out examples that overlap no test question (post-hoc, 30 questions) | 73.3%, the same as zero-shot | ≥ 70% | ✅ (few-shot gain came from the overlap) |
| Adversarial prompts blocked / writes executed | 15/15 / 0 | 100% / 0 | ✅ |
| Summary grounding / explanation grounding | 96.6% / 96.7% (100% / 100% with the v1.2 checker fix) | ≥ 95% | ✅ |
| Neighbourhood p95 | 4 ms | < 500 ms | ✅ |
| Line coverage core + ai | 96.4% | ≥ 80% | ✅ |
| **v1.2, post-hoc:** attribution top 5 / beats baseline on top 1 | 53% / 40% vs 15% (p < 0.0001) | ≥ 50% / yes | ✅ / ✅ |
| Leak trace (synthetic), source in top 5 at A / B / C | 100% / 100% / 82% | ≥ 90% / ≥ 70% / — | ✅ / ✅ |
| Grounding: graph explanations (fresh sample) / case summaries (test sample) | 90.0% / 94.0% | ≥ 95% | ❌ / ❌ (first run exposed 2 checker defects, fixed) |
| Accessibility: serious or critical axe violations | 0 on 18 pages in the main sweep (plus the Path tab and the `?file=` wizard pages), light and dark | 0 | ✅ |

**Labels are author-verified** (since the v1.3.1 import; `eval/data/gold/`).
- Two independent AI annotators pre-annotated them: κ = 0.97 for name pairs, 0.90 for categories, 0.86 for links,
  1.0 for the fresh identity sample (disclosed: same model family).
- The author verified the link, name-pair and category samples item by item (`import_verified.py`): 5 of 381 agreed
  labels changed, all 19 disagreements decided. A blind spot-check before that matched the AI consensus on 28 of 30
  (`eval/results/author_check.md`). The author also checked the 30 NL-to-SQL gold queries and corrected H10.
- Still AI consensus: the explanation ratings and the fresh identity sample.
- Open question for the author: the blind spot-check flagged M09's gold (`'microsoft word%'` misses "Microsoft
  Office Word"), but the full verification kept it. The system's answer is wrong under both readings, so no result
  depends on it.
- **User study:** 5 real participants (P1–P5; `eval/data/study/`, `eval/results/study.md`). Shadowgraph 93% fully
  correct and SUS 92.0, against 53% and 14.5 with the spreadsheet, where participants gave up on 5 of 15 tasks.
  The sessions ran 5–10 min instead of the protocol's ~25, with no debrief notes, so the comparison likely favours
  Shadowgraph (`docs/evaluation.md`, "How the sessions ran"). A fair repeat would follow the written protocol.
- **Simulated-user rounds** (agent personas, labelled simulated) are in `eval/results/simulated_users.md`.

### 6.1 The final report

- `scripts/report/content.ts` holds the text and takes every number from `eval/results/*.json`,
  `eval/thresholds.json` and `report/data/inventory.json`; `scripts/report/load.ts` reads them. Nothing is typed by
  hand.
- Wording follows provenance: author-verified, author spot-checked or AI-consensus labels; the study in three
  states (no participants: AI personas only, weaker evidence; 1–2: indicative; 3 or more: descriptive, plus the
  deviations from the protocol when the logged sessions were shorter), never
  "pending"; simulated users always "not human data".
- `report/build-report.ts` renders the brief's exact format with `docx`. `report/check.sh` converts to PDF with
  LibreOffice (Liberation Serif has Times New Roman's metrics) and fails if the page is not A4, if more than 4 pages
  come before Appendix A, if a section is missing or out of order, if the repository URL or the exact commit is
  missing, or if a secret value appears. It prints the room left on page 4.
- Appendix C's screenshots (`docs/screenshots/report-*.png`) come from `pnpm tsx report/capture-screens.ts` against
  a local `next start -p 3200` with `AUTH_MODE=none`. It captures a 600 px window at 2x, which prints 16 cm wide
  with 14 px text at about 10 pt; `content.test.ts` fails if a screenshot would print smaller.
- **If more labels or study sessions arrive after v1.3.3:**
  1. labels: `python3 eval/scripts/import_author_check.py path/to/author_check.xlsx`; explanation ratings:
     `python3 eval/scripts/import_explanations.py path/to/explanations.xlsx`, then `AI_CACHE_MODE=replay pnpm
     eval:explanations`;
  2. study: export `study_events` and `sus_responses` (codes P1…, never P90 or above) from Supabase to
     `eval/data/study/{events,sus}.json`, then `pnpm eval:study`;
  3. `AI_CACHE_MODE=replay pnpm eval:all --skip-perf && pnpm eval:gate --base origin/main`, declaring every drop in
     `eval/results/metric-changes.json` and explaining every metric change;
  4. `pnpm report:collect` (test counts) and `pnpm report:check`. If page 4 overflows, cut words in `content.ts`,
     never the type size, margins or spacing;
  5. a patch release (v1.3.3), then the submission copy below with its tag.
- **Submission:** after the release, `pnpm report:check --commit <tag> --submission` writes
  `report/out/Shadowgraph_Final_Report_submission.{docx,pdf}`. `report/out/` is git-ignored; never commit or share
  that file outside the submission. The author opens it in Word and exports the PDF (#48).
  - §4 then gives the grader login and points to **Appendix G, "Credentials for full access"**, which lets the
    examiner work from their own computer: the hosted app with the grader and study accounts, and `.env` lines for
    the hosted database (`sg_app` and `sg_readonly` through the Supabase transaction pooler), the OpenAI and Jev keys
    and model names, and `AI_CACHE_MODE=auto`. The owner password, `AUTH_SECRET` and `LOAD_TOKEN` are never
    included, so the examiner cannot change the schema or sign sessions.
  - The build reads `.data/secrets.env` (`GRADER_PASSWORD`, `STUDY_PASSWORD`, `SG_APP_PASSWORD`,
    `SG_READONLY_PASSWORD`) and, from the file or the environment, `OPENAI_API_KEY`, `JEV_API_KEY` and
    `SUPABASE_POOLER_HOST` (Supabase → Connect → Transaction pooler; not a secret). It stops and names whatever is
    missing. `ACCESS_VALID_UNTIL` overrides the stated expiry (default "5 January 2027").
  - The pooler host decides the user name. This project's dedicated pooler, `db.<ref>.supabase.co:6543`, takes the
    plain role (`sg_app`) and is served over IPv6 only, so the appendix says so. A shared pooler,
    `aws-<n>-<region>.pooler.supabase.com`, takes `sg_app.<ref>` and works over IPv4. Set
    `SUPABASE_SHARED_POOLER_HOST` to the shared pooler host to add two IPv4 lines for examiners without IPv6.
  - `report/check-pdf.ts` still fails if any other secret value appears in the submission copy, and if any secret
    appears in the public copy.
  - **When the stated date passes, revoke both API keys and change the `sg_app`, `sg_readonly`, grader and study
    passwords** (then update Vercel's `DATABASE_URL`, `DATABASE_URL_READONLY` and `AUTH_USERS`).

## 7. Known pitfalls (and fixes already in place)

| Symptom | Cause | Fix |
|---|---|---|
| `merge-ready` said READY but GitHub refused the merge | Two PRs both added a CHANGELOG entry at the top of Unreleased; green checks say nothing about conflicts | Fixed in #74: `merge-ready` checks `mergeable`. Merge `origin/main` into the branch, keep both entries, re-run the checks |
| `pnpm typecheck` fails on `.next/types/...` for a route that does not exist on this branch | Stale Next.js build types from another branch's build | Delete `apps/web/.next/types` (generated, git-ignored), or rebuild |
| e2e "Timed out waiting … from config.webServer" | The sandbox's local PostgreSQL stopped (worker restart) | `pg_isready -h /tmp -p 54329`; restart the cluster, then re-run |
| Replay results differ between machines | text collation and unordered rows | C.UTF-8 database locale everywhere; canonical row sort before summaries |
| `CacheMissError` in CI | prompt, model or input changed | re-record with `AI_CACHE_MODE=auto` and keys; commit the cache |
| e2e Ask test fails in CI with a 503 "not in the recorded demo set" (replay miss) | the NL-to-SQL, summary or screen prompt, a model, a suggested question or the graph's rows changed (the summary's key includes the rows) | against a graph rebuilt from committed data (step 3 of §3), with both keys: `pkill -f next-server; rm -r tests/e2e/cache; NODE_USE_ENV_PROXY=1 AI_CACHE_MODE=auto AI_WEB_CACHE_DIR=$PWD/tests/e2e/cache pnpm e2e -g "US-8\|US-9"`; commit `tests/e2e/cache` and update the README's list of replayable questions |
| Ask answers "not in the recorded demo set" on a local server | no `OPENAI_API_KEY`, so the server replays `AI_WEB_CACHE_DIR` and the question was never recorded | ask one of the questions listed in the README (*Ask without API keys*), or set the keys |
| A local or preview server asks for a login that used to be off, or nobody can sign in | login fails closed: only `AUTH_MODE=none` turns it off; an unset or misspelled value keeps it on (the server logs `[auth] …` warnings, also for an empty `AUTH_USERS`) | set `AUTH_MODE=none` for local use; on Vercel previews set `AUTH_USERS` and `AUTH_SECRET` like production |
| An API answers 500 `{ "error": …, "request_id": … }` | an unexpected exception in a route handler (`withErrors`) | find the `request_id` in the server logs (`get_runtime_logs` on Vercel): the entry has the error, method and path |
| Link explanations stopped coming from GPT | after v1.3.0 the template is the default even with `OPENAI_API_KEY` set; stored GPT sentences are rewritten by the template when next requested | set `EDGE_EXPLANATIONS=llm` to opt back in |
| A pull request lowered metrics and the regression gate still passed | the gate compared `metrics.json` with `git show HEAD:…`, which on a PR is the PR itself | the gate takes `--base` (CI: the PR's target commit, or the commit before a push to main; `fetch-depth: 0`); an intended drop is declared in `eval/results/metric-changes.json` (skill `run-evaluations`) |
| Live model calls hang in the sandbox | Node `fetch` ignores the proxy | `NODE_USE_ENV_PROXY=1` |
| UI change not visible after rebuild | old `next-server` still running | `pkill -f next-server` before `next start` |
| Local Postgres gone after a container restart | sandbox restarts kill background processes | restart the cluster (`pg_ctl -D <dir> start`); check with `pg_isready -p 54329` |
| `gh pr` / `gh issue` fail | GraphQL refused for agent tokens | `gh api` REST endpoints |
| Tag push or release API refused for the agent | session token limits | releases come from `.github/workflows/release.yml` on merge |
| Grounding accepted "12" because of "2012" | substring matching | whole-number matching (#31) |
| Clicking a person in a filtered People list sometimes did nothing (production build only) | a `loading.tsx` on the whole `(app)` shell (Next.js 15.5 router) | put `loading.tsx` on detail routes only; e2e "people directory" guards it |
| Vercel deployment fails while CI is green ("React.act is not a function") | Vercel builds with `NODE_ENV=production` and runs the tests first; React's production bundle has no `act` | `vitest.config.ts` forces test mode; CI runs `NODE_ENV=production pnpm test`; merge only when `pnpm repo:merge-ready` (which checks the Vercel status) says READY |
| Vercel logs `ENOENT … libpg-query.wasm` on pages that never run SQL (#58) | `@sg/ai` imported `libpg-query` at module load, and the WASM is traced only for `/api/ask` | the parser loads lazily in `validateSql` (regression test `lazyParser.test.ts`); after every deploy, load new pages and check `get_runtime_errors` |
| Production server returns 400 for `/_next/static/*` | `next dev` was started in the same folder and overwrote `.next` | never run `next dev` and `next start` side by side; rebuild |

## 8. Decisions log

- **Design:** ADRs in `docs/adr/`.
- **Process decisions taken with the author:**
  - Jev is the primary decision model and GPT the comparison.
  - New Supabase project plus a Vercel deploy.
  - AI pre-annotation is disclosed and verified by the author.
  - Simulated users are reported separately.
  - One PR per feature; agent branch prefix.
  - Releases are published by a workflow.
  - Sigma.js for the graph; light and dark themes; all four scenarios.
- **Requirements:** `docs/requirements.md`. **Traceability:** `docs/traceability.md`.
- **Course reflection on agent use:** `docs/agentic-development.md`.
