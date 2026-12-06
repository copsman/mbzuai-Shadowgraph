# Changelog

All notable changes. Format: Keep a Changelog; versions follow SemVer.

## [Unreleased]

## [1.3.5] — 2026-12-06

### Fixed
- **Server pages read a repeated query key as an array.** `/search?q=a&q=b` threw a `TypeError`, and `?page=1.3`
  gave a fractional OFFSET. `readParams` keeps each key's first value and `pageParam` accepts only whole pages ≥ 1;
  used on every page that reads `searchParams`, with tests.
- **"Explain this graph" shared its rate-limit counter with edge explanations**, so 15 edge explanations in a minute
  blocked it. It now has its own key (`graph-explain:<user>`), with a test.
- **Report:** direct time links are scoped to one device or software, as the link rule does.
- **Docs:** one `pnpm eval:targets` line in the README instead of two; the `eval-latency` command and `DB_POOL_MAX`
  are documented; the `sg profile` help names its 1,000-file sample; a comment in `decide.ts` named union-find.
- **README:** the setup without Docker ends with `pnpm db:migrate`, and the two `eval:all` lines are marked as
  alternatives (a run with perf writes this machine's timings, which the reproduction check would report as a diff).

## [1.3.4] — 2026-12-06

### Added
- **A fifth real study participant (P5).** The user study now has n = 5, the protocol's maximum: Shadowgraph 93%
  fully correct (SUS 92.0) against 53% (SUS 14.5) with the spreadsheet.

### Changed
- **Report:** the §4 and Appendix G lists keep the 6 pt paragraph spacing after every item; Table A6 says its shares
  are of non-generic edges; the level C leak sentence gives both rates ("ahead of the scorer", not "beats", at
  p = 0.63).
- **Docs:** ADRs 003, 004 and 006 list their rejected alternatives; ADR-004 gains a Context paragraph; README notes
  the per-instance rate limits and `pnpm eval:targets` after a single eval script.

### Fixed
- **`isGiveUp`** missed "I dont know.." (two full stops); it now allows any closing punctuation, with a regression
  test.
- **ADR-001** said the web app never writes edges; it updates their cached explanation columns (migration 007).
- **HANDOVER** gave line coverage as 96.3%; the measured value is 96.4%.

### Removed
- Three unused UI components (`scroll-area`, `select`, `separator`).

## [1.3.3] — 2026-12-06

### Added
- **Blind author check of the explanation ratings.** `eval/scripts/make_explanation_check.py` builds
  `eval/labeling/explanations.xlsx` from the blind A/B sample, with no AI rating and no hint which side is the
  template. `eval/scripts/import_explanations.py` validates every row, writes `eval/data/gold/explanations.json`
  (which `eval-explanations.ts` already prefers) and `eval/results/explanations_author_check.json` (how often the
  author agreed with the two AI raters where they agreed).
- ADRs 002, 005, 007, 008 and 009 list the alternatives that were considered; ADR-001 explains why the polymorphic
  `edges` table has no foreign keys and where integrity comes from instead.

### Changed
- **One search entry point in the top bar.** The file-only "Search files…" box is gone; the "Search or jump to…"
  button (Ctrl/⌘+K) opens the palette, which finds files, people and pages and hands text to Search or Ask.
- Report clarity: overloaded sentences split (§2 design decisions, §3 testing, evaluation method, new features);
  "link-analysis workspace", "graph summaries" (whole visible graph) vs "edge explanations" (one link), and the
  System Usability Scale spelled out. Table A1 lists the migrations that exist (001–007), read from
  `packages/db/migrations`; Table A5's cost moved from a latency row into the caption. §4 shows the reproduction
  check `pnpm eval:all --skip-perf && git diff --exit-code eval/results`.
- README: Perl is needed for `pnpm test:integration`, about 2 GB of disk, the reproduction check, and a note that a
  re-extraction differs slightly from the committed metadata. `scripts/fetch-govdocs.sh` works on macOS (`wc -c`,
  `shasum`).
- AGENTS.md: the "SQL only in `packages/db`" rule names its one exception, read-only measurement queries in
  `eval/scripts`.

### Fixed
- **NL-to-SQL validator:** a nested CTE could shadow `cases`, `identity_feedback`, `schema_migrations` and other
  tables missing from the validator's list of known tables. The list now covers every table, and a test reads the
  migrations and fails when a new table is missing (regression tests for the nested `cases` and
  `identity_feedback` CTEs).
- HANDOVER: neighbourhood p95 is 4 ms (from `eval/results/metrics.json`), not 5 ms.

## [1.3.2] — 2026-12-06
### Added
- **How the user-study sessions ran.** `sessionTiming` (`@sg/core`, unit and property tests) measures each logged
  session's length, the pause between the two tool blocks and the time before each give-up. `eval-study.ts` writes
  them to `eval/results/study.{json,md}`. The sessions ran 5.4–9.8 min instead of the protocol's ~25, with 30–149 s
  between blocks and no debrief notes, and the spreadsheet give-ups came after 4–34 s. `docs/evaluation.md` lists
  these deviations.
- Table 1 shows two post-hoc rows under the headline numbers: the link validity weighted by each rule's share of
  edges (84.9% [76%, 91%]) and the NL-to-SQL accuracy with held-out prompt examples (73.3% [56%, 86%]).
- **ADR-011, investigation scenarios:** evidence scores in pure code (named weights, noisy-OR), cases as
  snapshots, dropped files read in the browser only; with the alternatives that were rejected.
  `docs/architecture.md` gains an "Investigations and cases" section and lists the label, link-sample and
  user-study data.
- `eval/scripts/targets.ts`: the pre-registered target table as a pure function, used by `pnpm eval:targets`.

### Changed
- **The report no longer calls the user study "as planned".** §3 gives the session lengths, the missing debrief
  notes and the median time before a give-up, and says the comparison likely favours Shadowgraph. §5 says "short
  sessions", and Table F1 names the deviation. The README, HANDOVER and `docs/architecture.md` say the same. The
  wording follows the data, so a study run to the protocol drops it.
- `docs/evaluation.md` separates the pre-registered targets (informational) from the CI regression gate (base
  commit). The `$comment` in `thresholds.json` still describes a threshold gate; the file stays unchanged because
  it is the pre-registration.
- **Report clarity (third blind review):** ECE is defined where it is first used; "Ask" names the plain-English
  question feature throughout; the four investigations are listed; the edge count says what it is compared with;
  the read-only-role test says the validator was bypassed; the level-C leak result says when the title-only
  baseline is ahead; Appendix D cites Tables D1 and D2. Main report still 4 pages.
- **The link sample's floor of 8 per rule** is described as it works: a quota with a floor before a random cut to
  100, so a rule can end with fewer than 8 (`docs/evaluation.md`, `eval-links.ts`, `links.md`, Table A6).
- ADR-001 and ADR-004 quote the current measured values (p95 4 ms; identity v2 92.0% and F1 0.67 vs 0.57).
- `eval/results/targets.md` explains that `beats_baseline` is a point estimate, not a significance test.
- README "Without Docker" steps: the PostgreSQL 16 binaries' path on Debian/Ubuntu, an absolute data directory
  the `postgres` user can write, and client commands over localhost (checked on a fresh cluster). Run times
  corrected: the graph rebuild takes under a minute, `eval:all` about three.

### Removed
- `docs/diagrams/architecture.{mmd,png}`, an outdated duplicate of the report's Figure 1
  (`report/figures/architecture.png`).

### Fixed
- **`eval/results/targets.{json,md}` showed a stale coverage value** (94.9% instead of 96.3% from `metrics.json`),
  and the HANDOVER quoted it. Regenerated; `targets.test.ts` now fails whenever the committed table disagrees with
  the committed metrics and thresholds.
- **Report §4:** the "Submitted version" bullet wrapped the commit hash onto a second line and stretched the spaces
  of the first. It now reads "v1.3.1, commit <hash>" on one line, which also gives page 4 of the submitted copy a
  line to spare (it had 1 pt). Regression test in `content.test.ts`.
- **`sg extract --threads` is validated.** Only `N` or `N-M` with thread numbers 0–999 and M ≥ N are accepted;
  `0-abc` and `5-2` used to give zero threads and a successful run with no files, and now stop the command before it
  touches the database (`options.test.ts`).
- `/api/health` and `/api/logout` are wrapped in `withErrors` like every other API route; a test checks that every
  route handler is (`with-errors.test.ts`).
- Removed the unused `fmtDate` from `apps/web/src/lib/server.ts` (the pages use the one in `lib/labels.ts`).
- **Each read-only layer for generated SQL is now tested on its own.** The role's read-only default and the READ
  ONLY transaction with a 3 s timeout that `readonlyExecutor` opens hid each other, so removing the executor's
  (a grader's mutation test) went unnoticed. `readonly.int.test.ts` now checks the role's settings, and runs the
  executor as a role without them: the transaction must be read-only with a 3 s timeout and refuse a temporary table.
- CI also fails when the replayed `eval/results/targets.{json,md}` differ from the committed ones, not only
  `metrics.json`.
- The `deploy` skill describes least-privilege grants for new tables (migration 007), not a blanket `for all` policy.

### Security
- **The web server's database role writes only what the web app writes.** Migration
  `007_app_role_least_privilege.sql` replaces the SELECT/INSERT/UPDATE/DELETE that migration 006 gave `sg_app` on
  every table: it keeps SELECT everywhere and grants INSERT on `ask_log`, `search_log`, `llm_calls`, `cases`,
  `identity_feedback`, `study_events` and `sus_responses`, UPDATE only on the columns the app's upserts and updates
  set (including `edges.explanation` and `explanation_source`), and no DELETE or TRUNCATE. Each table keeps one
  `sg_app` policy, now `for select` where the app does not write. `rls.int.test.ts` checks every table's grants,
  refuses graph writes as `sg_app`, and runs every web write function as `sg_app` (with a check that the list covers
  every write function the web app imports). Apply 007 to the hosted database after 006 (`docs/deployment.md`).
  ADR-009 no longer says the app "only reads".
- **`/api/health` no longer returns database error text.** The public route answered a failed check with the
  database error (host, role, reason); it now answers 503 `{ status: "error", error: "database unavailable",
  request_id }` and logs the error with the request id (`api-study-health.test.ts`).

## [1.3.1] — 2026-12-06
### Added
- **User study with 4 real participants** (#46): Shadowgraph 92% fully correct (mean F1 0.99, SUS 91.9) against 58%
  (F1 0.61, SUS 13.1) with a spreadsheet; participants gave up on 4 of 12 spreadsheet tasks and none with
  Shadowgraph. Sessions exported read-only from production to `eval/data/study/`; `eval-study.ts` now counts
  give-ups and runs in `eval:all`.
- The report states the verification counts, the blind spot-check and the study results; the README, HANDOVER and
  `docs/evaluation.md` describe the verified labels and the study.
- **Report Appendix G, "Credentials for full access" (submitted copy only).** The submission build adds the hosted
  app's two accounts and `.env` lines for the hosted database (`sg_app` and `sg_readonly` through the Supabase
  pooler), the OpenAI and Jev keys and model names, so the examiner can work from their own computer; they are valid
  for one month. Never the owner password, `AUTH_SECRET` or `LOAD_TOKEN`. `scripts/report/access.ts` builds the
  lines and decides which secrets the PDF check may allow; `access.test.ts` covers both. The public build only says
  where the credentials are.
- `report/figures/render.mjs` renders the report figures at device scale 3.
- Appendix G supports the project's dedicated pooler (`db.<ref>.supabase.co:6543`): the user name is the plain role
  there (`role.<ref>` only on the shared pooler), the appendix says the host is IPv6-only, and
  `SUPABASE_SHARED_POOLER_HOST` adds the two database lines through the shared pooler for IPv4 networks
  (`access.test.ts`, `content.test.ts`).
### Changed
- **Evaluation labels are author-verified** (#45). The author verified the AI pre-annotations of the link, name-pair
  and category samples item by item (`eval/data/verified/*.xlsx` → `import_verified.py` → `eval/data/gold/`): 5 of
  the 381 agreed labels changed (name pairs 2, files 3, links 0) and all 19 disagreements were decided, so the samples
  are back at their pre-registered sizes. Re-run in replay; the 22 Jev/GPT calls for the returned disagreements were
  recorded once and committed. Metric changes: link validity 88.7% → 88.0% (weighted 85.5% → 84.9%), identity v1
  76.8% → 76.0%, identity v2 92.9% → 92.0% (baseline 91.0%), category accuracy 71.4% → 71.0%. No target changes
  status. The blind spot-check done first matched the AI consensus on 28 of 30 agreed items (93.3%).
- **NL-to-SQL gold verified.** The author confirmed 29 of the 30 gold queries and corrected H10 (it ignored the author
  role); `eval-nl2sql.ts` applies `eval/data/gold/nl2sql_gold.json`. The corrected query returns the same rows, so
  no NL-to-SQL result changes.
- **Edge explanations use the template by default**, as the design decided (AI raters preferred it). GPT writes
  them only with `EDGE_EXPLANATIONS=llm` and `OPENAI_API_KEY`. A stored explanation of the other kind is not shown
  and is rewritten in the configured mode when next requested (`edge-explanations.test.ts`).
- One `NodeKey` zod schema in `@sg/core` (with `parseNodeKey`) validates graph node keys in every graph route and
  in `@sg/db`'s graph queries.
- The web server takes its model configuration from `loadAiConfig`, like the worker and the evaluations.
- `AskResponse` is derived from `@sg/ai`'s `AskResult` (type-only import; a test keeps server packages out of client
  components).
- Removed the unused `withCorrelation` logger helper.
- Integration tests for `neighborhood()` (generic hubs, the per-hub cap, identity starts) and `fileDetail`.
### Fixed
- **Login fails closed.** Only `AUTH_MODE=none` turns login off; an unset, empty or misspelled value used to turn
  it off and now keeps it on. The server logs a warning once for an unknown `AUTH_MODE`, an `AUTH_USERS` without a
  `user:password` entry and an `AUTH_SECRET` shorter than 32 characters (`session.test.ts`, including the
  middleware).
- **Route errors answer JSON.** Every API route handler is wrapped in `withErrors`: an unexpected exception (for
  example the database being down) is logged with the request id, method and path, and the client gets a 500
  `{ error, request_id }` instead of an HTML error page (`with-errors.test.ts`).
- **Ask without API keys.**
  - A relative `AI_WEB_CACHE_DIR` is resolved against the repository root, so `pnpm start` (which runs in
    `apps/web`) finds `tests/e2e/cache`.
  - The five suggested questions on the Ask page are recorded there, through the app's own code path, and listed in
    the README; an e2e test clicks each one.
  - A question that is not recorded answers 503 `code: "not_recorded"` with "not in the recorded demo set…" instead
    of a generic 502.
- **"Explaining…" no longer sticks.** When an edge explanation request fails, the button is freed and an alert says
  so, on the page graphs and in the link-analysis details panel (`page-graph.test.tsx`, `graph-panels.test.tsx`).
- **"Who wrote this?" saves its case when the AI summary fails**: it falls back to the template summary, as the
  other investigations do (`scenarios-api.test.ts`).
- **Worker numeric options are validated.** `--concurrency`, `--window` and `--seed` reject `abc`, `0` or `-1`
  with a clear message instead of passing `NaN` or `0` to the stage (`options.test.ts`).
- **The regression gate compares with the base commit.** On a pull request it compared `metrics.json` with the
  PR's own HEAD, so a PR that lowered and committed metrics passed. `pnpm eval:gate --base <ref>` now compares with
  the PR's target commit (CI: the base SHA, or the commit before a push to main; checkout with full history). Every
  gated metric must stay at or above the base, and a drop passes only when `eval/results/metric-changes.json`
  declares it with the exact old and new values and a reason (`eval/scripts/regression.test.ts`).
- **Typed file page.** `fileDetail` returns typed rows (`FileDetailRow`, numeric `id` and `size_bytes`, flags in
  rule order), so the file page no longer casts every field.
- Figure 1 shows the system at run time with one arrow convention and the database role of each path (owner,
  `sg_app`, `sg_readonly`).
- The report states the held-out NL-to-SQL result in the abstract, the category comparison (macro-F1 and
  calibration against the baseline), what the CI gate compares, when edge explanations use GPT, that the Table 2
  criteria came after the proposal, the data scope (20 of the Govdocs1 threads) and every change from the proposal
  in Table F1.
- Stale docs: ADRs 001–010 in the HANDOVER, the `cases` and `identity_feedback` tables in `docs/architecture.md`,
  the axe page count in `docs/traceability.md`, the database pool comment (`sg_app` when hosted) and the
  `sg identities` help text (constrained clustering, not union-find).

## [1.3.0] — 2026-12-05
### Added
- **NL-to-SQL with held-out few-shot examples (post-hoc).** Eight new examples (`FEW_SHOT_HELDOUT`, evaluation only;
  the app keeps its prompt) teach the same skills on columns and question shapes no test question uses. A
  mechanical overlap rule (`eval/scripts/overlap.ts`, unit- and property-tested) flags all 8 manually listed
  overlaps for the production examples and none for the held-out set. Criteria were committed first (accuracy
  ≥ 70%, valid SQL ≥ 95%, all 30 questions). Result, recorded once and replayed in CI: 22/30 (73.3%, CI 55.6–85.8%)
  with 96.7% valid SQL, so both criteria are met, but it is the same as zero-shot (22/30; McNemar p = 1.00) and
  below the production examples (26/30). Few-shot examples add no measurable accuracy once the overlap is gone.
  `ask()` takes `examples: "default" | "heldout"`; the default prompt and its recorded calls are unchanged.
- **Ask is tested end to end in CI.** The two Ask e2e tests no longer skip without keys: the keyless run replays the
  model calls recorded for their questions (`tests/e2e/cache`). The web server honours `AI_WEB_CACHE_DIR` (local
  only; always live on Vercel) and the Ask route accepts a replay cache in place of keys (`webAiOptions`,
  `askSetup`; `ai-options.test.ts`, `api-ask.test.ts`).
- **Identity v2 on a fresh sample (post-hoc).** v2 was designed after v1's errors on the original test sample, so
  it is now also scored once on 100 new name pairs (seed 20261204), disjoint from the test and development samples.
  The sample and criteria were committed before any label or prediction existed. Two blind AI annotators labelled
  it and agreed on every pair (κ = 1.0; same model family, disclosed in `eval/data/annotations/README.md`). Result:
  v2 93.0% (CI 86.3–96.6%) against 87.0% for the rule baseline and 79.0% for v1. F1 for "same" is 0.74 for v2
  against 0.48 for the baseline; McNemar p against the baseline is 0.11. Both post-hoc criteria are met. Script
  `eval-identity-confirm` with recorded Jev calls; `binaryScores` helper with unit and property tests.
- **Post-hoc rigor checks of the pre-registered results** (second blind review). None changes a pre-registered metric
  or threshold; each adds a separately named, replayed metric.
  - `eval-nl2sql-overlap`: 8 of the 30 NL-to-SQL test questions closely match a few-shot example (listed with the
    example in `eval/data/nl2sql/fewshot_overlap.json`). Without them, accuracy is 18/22 (81.8%, CI 61.5–92.7%)
    against 17/22 zero-shot, so most of the few-shot gain came from the overlap.
  - `eval-links` also weights the stratified sample by each rule's share of edges: 85.5% (CI 76.1–91.7%) against
    88.7% unweighted (`stratifiedProportion` in `@sg/core`, unit-tested).
  - `eval-perf` also times the 30 largest hubs with generic values shown: p95 13 ms at a median of 44 nodes.
- **Report clarity.** Figure 1 redrawn so its text prints at about 10 pt; table captions moved below the tables, so
  every body paragraph has 0 pt before; Table 1 gives intervals for the identity and category accuracies; the
  overlap, the weighted link estimate and the round-4 persona prompt change are stated in §3; Appendix A starts with
  a components table; new Appendix F lists every change from the proposal with its reason; one name per feature;
  jargon defined where it first appears. Tests in `scripts/report/content.test.ts`.
- **Usefulness evidence in three honest states (#46).** The report no longer says the user study is "pending". With
  no real participant it says the planned study was replaced by AI personas and that this is weaker evidence; with
  1–2 participants it reports them as indicative and names the shortfall against the planned 3–5; with 3 or more
  it reports the study as planned. "Changes from the proposal" says which state applies. The simulated paragraph and
  Table D1 now give the spreadsheet side of rounds 1–2 as well: the personas were faster with the spreadsheet,
  which an agent reads all at once. Tests cover every state.
- **Blind author spot-check of the AI labels (#45).** `make_author_check.py` fixes a seeded sample: every item the
  two AI annotators disagreed on (19), a random 10 agreed items per kind and 5 NL-to-SQL gold answers. It writes
  `eval/labeling/author_check.xlsx`, which shows the same evidence the annotators saw but not their labels.
  `import_author_check.py` validates the filled sheet against the committed sample. Gold labels gain a third source,
  `ai-consensus-author-checked`: the author's labels where checked, the AI consensus elsewhere, and the decided
  disagreements back in. `eval-author-check` reports the author's agreement with the AI consensus (Wilson
  interval). The report and docs describe the labels by their real provenance and no longer say "pending" or
  "verified by the author".
- **Clue fields show the file's own values (#66, first part).** In "Trace a leaked document" and "Who wrote
  this?", each clue field for a collection file says what is in the file ("In the file: …", or "Not recorded in
  the file"), so an operator can see what an empty field stands for. The values come from the same lookup the
  trace uses (`GET /api/scenarios/clues`), and what is sent is unchanged. "Who wrote this?" no longer shows the
  Author and Last edited by fields, which it never used. The rest of #66 changes benchmark inputs and is planned
  after the submission.
- **Find a path by typing two names (#65).** The Path tab in link analysis has labelled **From** and **To**
  fields that search files and people, so "how are A and B connected?" no longer needs both items in the graph
  first. An empty workspace offers "Or find how two items are connected". The add-item search now has a visible
  label. Found by simulated users (round 4, not human data): none of three personas could start a path.
- **Search by creation year (#63).** `/search` has "Created from (year)" and "Created to (year)" fields
  (inclusive, UTC), so a count from Ask can be checked by hand. Files flagged "Date after collection" show the
  flag in the list and come after the other files, instead of topping the newest-first list. Found by simulated
  users (round 3, not human data).
- **Final report generator (#28).** `pnpm report` builds the course report as a Word document in the brief's exact
  format, from the committed results only. The wording follows provenance: provisional labels until the author's
  verification is imported, the user study "pending" until real results exist, and the grader login only in the
  submission copy (`--submission`, git-ignored). `pnpm report:check` converts it to PDF and fails if the page is not
  A4, the main body exceeds 4 pages, a section is missing or out of order, the repository URL or exact commit is
  missing, or a secret value appears. Tests: `scripts/report/content.test.ts`, `scripts/report/pdf-checks.test.ts`.
- **Figures and screenshots for the report:** a compact v1.2 architecture figure, the detailed figure updated for
  v1.2, and new screenshots (Overview, link-analysis workspace, leak trace, file page).

### Fixed
- **Appendix C screenshots print at about 10 pt** (second blind review: they were 3–5 pt). They are now 600 px
  windows printed at the full text width, each clipped to what its caption describes, and captured by a committed
  script (`report/capture-screens.ts`). A test computes the printed text size from each image.
- **Docs describe what was actually done.** The README and `docs/evaluation.md` said, in the present tense, that the
  author had re-labelled a blind sample and that a user study was planned at 3–5 people. At this commit no person
  has checked any label and no real study has run; both now say so (status lines, limitations), and the team row
  names the two open items (#45, #46). Accessibility count corrected to 18 pages (the year-filter search page was
  missing from the list). Found by a blind AI grading pass.
- **Integration tests no longer change the shared `sg_readonly` password.** `readonly.int.test.ts` set the
  cluster-wide role's password to a test value, after which `pnpm eval:nl2sql` failed with a misleading
  `CacheMissError`. It now logs in with the password the environment expects and restores the previous password
  afterwards. Playwright's default read-only URL now matches `.env.example`, and the Playwright config reads `.env`
  like the CLI does.
- **`pnpm test:integration` works out of the box.** Compose creates `shadowgraph_test` on first start
  (`docker/initdb/`); the README gives the command for an existing volume, the `--wait` flag, the commands for a
  PostgreSQL without Docker, `playwright install`, the κ script and `eval:simulated`, which keys the local app
  needs (Ask only), and the real cause of a `CacheMissError` in `eval:nl2sql`.
- **The hosted security setup is in code.** Migration `006_app_role.sql` creates the web server's role `sg_app`
  (not the owner, no `BYPASSRLS`), one policy per table, no `TRUNCATE`, and read-only access to the migration
  record. It reproduces what was set up by hand on Supabase. `rls.int.test.ts` fails if a table lacks RLS or its
  policy. The comment in migration 003 no longer says the hosted server connects as the owner, and
  `docs/deployment.md` gives the current migrations and identity count and says rate limits are per instance.
- `scripts/fetch-govdocs.sh` pointed to a `data/manifest.json` that does not exist; it now names
  `data/govdocs1-SHA256SUMS`.
- **Report and documentation accuracy (blind-grader findings).**
  - **Identity results:** the report states the class balance (7 of 99 test pairs are "same", so always answering
    "different" also scores 92.9%) and gives F1 (0.67 for v2 against 0.56 for the rule baseline). It no longer
    claims every test sample was used once: the identity sample scored v1 and v2. It notes the post-hoc checker fix
    behind the 100% grounding rates, and that AI raters preferred the template explanations (24 to 0).
  - **Conclusion:** it drops a calibration claim the results contradict, and qualifies label-based numbers by
    their label source.
  - **Graph libraries:** Sigma.js draws the workspace; Cytoscape.js still draws each page's small graph.
  - **§4:** it points to the README and lists the `.env` and read-only-password steps.
  - **Tables:** no empty paragraphs after them; the paragraph that follows gets 6 pt instead.
  - **Figure 1:** shows the interfaces and which parts call each model service.
  - **`.env.example`:** the real auth modes (`password`/`none` with `AUTH_SECRET`/`AUTH_USERS`; the unsupported
    Supabase mode is gone), empty API keys and `AI_CACHE_MODE=replay`, so a copied `.env` works without keys.
  - **`docs/architecture.md`:** current routes, both graph libraries, ADR-010, and the label change.
  - **README:** 18 accessibility pages.
- **`pnpm repo:merge-ready` missed merge conflicts.** It printed READY for #71, whose checks were green but whose
  CHANGELOG conflicted with a PR merged just before. It now also requires the PR to be open and conflict-free, and
  waits while GitHub is still computing mergeability. Regression tests in `scripts/repo/merge-ready.test.ts`.
- **Names that looked like links now are links (#62).** In a file's Metadata block, the author, last editor,
  software and camera open their pages, like the names under Connections. A last editor who is the author under
  another spelling links to the author. Titles in search results open the file too.
- **Jargon explained (#62).** Model ids read "TypeSafe Jev 1.14.0 with identity rules v2" instead of
  `jev-1.14.0+v2`; "p(same)" reads "same-person probability"; every "generic" badge explains itself and links to
  new Help entries (`/help#generic`, `/help#models`). Found by simulated users (round 3, not human data).

### Changed
- **Title:** "Shadowgraph: Finding Hidden Connections Between Files from Their Metadata". Email headers were dropped
  from the title and kept on the roadmap (#40, milestone "M5 Next").
- **README:** the team row and the AI-assistance note now state that label verification (#45) and the real user
  study (#46) are in progress, instead of describing them as done.
- **Coverage record:** `eval/results/coverage.json` refreshed to 94.9% (was 92.8% at v1.0).
- **Code quality (no change in behaviour or results).** A full replay rebuild gives the same counts and table
  fingerprints, and the evaluation metrics are unchanged.
  - Model output is checked with zod: a Jev answer or a GPT reply of the wrong shape raises `ModelOutputError`
    instead of being cast. Explanations, case summaries and the Ask summary fall back to their templates, as they
    already did when a model was unavailable. Prompts, request bodies and cache keys are unchanged.
  - `sg identities` and `sg categorize` reject an unknown `--model` before connecting, listing the choices.
  - The worker's SQL and the SQL of `/api/study`, `/api/health` and the people page moved into typed functions
    in `@sg/db`. `sg load`, `sg link` and `sg identities` now replace their tables in one transaction, so a
    rebuild that fails part-way keeps the previous data.
  - jsonb values are typed (`JsonValue`, `JsonObject`); the `as never` casts in non-test code are gone.
  - The link-analysis workspace is split into hooks and components (same DOM, labels and roles).
  - `sg extract` reuses `mapPool` from `@sg/core`. Unused `@supabase/ssr`, `@supabase/supabase-js` and
    `AI_CACHE_DIR` were removed. Two misplaced doc comments were moved to their functions.

## [1.2.0] — 2026-12-02
### Added
- **Investigation scenarios (US-20 – US-24), `/investigations`:** four guided playbooks, each ending with ranked
  leads and their evidence, a timeline, a grounded AI summary (template fallback) and "Open in link analysis".
  - **Trace a leaked document:** start from a file in the collection or **drop a file**. The file is read in the
    browser only (SHA-256, PDF information, Office properties, photo EXIF) and never uploaded. Shadowgraph finds
    likely sources (exact copy, similar title, same organization, software, work session, time) and the people
    behind them. Scores use noisy-OR, so added evidence never lowers a score. Copies of one document count once
    per person.
  - **Who wrote this document?** ranks people whose other files resemble it, against a frequency baseline.
  - **Person footprint:** monthly activity, collaborators (co-editing and shared work sessions), files and flags.
  - **Tampering and backdating check:** files whose metadata contradicts itself (date order, software mismatch,
    many revisions in little time).
  - **Cases:** save any result with notes (migration 005, `cases` with RLS), reopen it under `/cases/[id]`, and
    print a report (`/cases/[id]/report`).
  - The Overview gets "Start an investigation" cards; the sidebar gets **Investigations**.
- **v1.2 feature benchmarks** (post-hoc criteria committed before the runs; `docs/evaluation.md`):
  - attribution (`eval-attribution`): top 5 53%, and it beats the frequency baseline on top 1 (40% vs 15%);
  - synthetic leak trace (`eval-leak`): source in the top 5 at 100% / 100% / 82% across the three difficulty
    levels;
  - grounding of the new AI text (`eval-graph-ai`, with a `--confirm` fresh sample): graph explanations 90.0%,
    case summaries 94.0% on the test sample, so both miss the 95% target;
  - simulated-user round 3 on the new features (labelled simulated);
  - axe scans now also cover `/graph`, `/people/review` and the investigation pages in dark mode.
### Fixed
- Inactive tabs and empty picker lists failed axe contrast and ARIA checks (found by the new scenario e2e tests).
- `normalizeName` was not idempotent for values that become a bare address only after cleaning (`"0@0 !"`).
  A random property test could therefore fail any build, including Vercel's. None of the 6,843 real names are
  affected, so the graph and evaluations are unchanged. A regression test was added.
- The Ask end-to-end test matched two elements by label; it runs only with an OpenAI key, so CI had skipped it.
- Production logged `ENOENT … libpg-query.wasm` on the person-footprint and tampering pages (#58). Importing
  `@sg/ai` loaded the SQL parser, whose WASM file Vercel ships only with `/api/ask`. The parser now loads when a
  query is validated, and a regression test checks this.
- "Who wrote this" dropped relevant candidates: `authorCandidates` cut its candidates by file id, not by
  relevance. Found on the attribution development sample.
- The grounding check rejected faithful text:
  - quoted version strings such as "DC260 (V01.00)";
  - scores written as one-decimal percentages (88.5%).

  In production, about 90% of AI case summaries were replaced by the template. Found by the grounding benchmark.
- Leak and author results could differ between databases. Found by CI's keyless replay:
  - `leakCandidates` used `LIMIT` without `ORDER BY`;
  - ties were broken by identity ids, which change when the graph is rebuilt.

  Queries are now ordered, and ties are broken by name and file id. A property test shuffles the input rows.
- Investigation wizards, found by simulated users (round 3, agent personas):
  - The file and person search boxes had no visible label, so none of the three personas could start a leak trace
    or an author ranking (#60).
  - The leak wizard can now trace a copy described by its metadata alone ("Describe it", #61).
  - File pages offer "Trace as a leak" and "Who wrote this?", which open the wizard with the file already chosen.
  - Counts read "1 file" and "1 person" (#62).
- Found by fresh simulated users (round 4):
  - the leak timeline showed "undefined" instead of the file name;
  - "Choose another" kept the old results;
  - the Ask question box had no visible label;
  - the wizard file search needed the exact phrase (every word now matches);
  - the date field now says UTC;
  - author evidence names its file;
  - the leak wizard says the chosen file is excluded and points to "Describe it".
- `pnpm repo:merge-ready` blocked on a cancelled check run that a newer run of the same check had replaced.

## [1.1.0] — 2026-12-02
### Added
- Repository conventions: branch rule that marks agent work (`<agent>/<type>/<topic>`), Conventional Commit PR
  titles, author labels, issue and PR templates, `CONTRIBUTING.md`.
- **Tests required**: the Conventions check fails `feat`/`fix` PRs that change code without changing tests;
  `pnpm build`, the Vercel build and CI run tests before building; `pre-push` hook runs `pnpm check`.
- CI builds the web app and runs the Playwright e2e suite after all other checks.
- Roadmap & Kanban issue regenerated by a workflow; labels, milestones and 48 issues (requirements US-12–US-24,
  fixed bugs, backlog, human tasks).
- Release workflow: GitHub releases and tags from `docs/releases/vX.Y.Z.md`; notes for v0.1.0 and v1.0.0.
- Agent instructions: `AGENTS.md`, `CLAUDE.md`, 13 project skills and 11 pinned third-party skills
  (`.claude/skills`, `.agents/skills`), `docs/agent-skills.md`, `docs/HANDOVER.md`,
  `docs/agentic-development.md`; tests keep the skills index and the documented branch rule in sync with CI.
- `pre-push` hook also checks the branch name and the tests-included rule locally (`scripts/repo/check-local.ts`).
- **New interface (US-12, US-13):** Tailwind CSS v4 + shadcn/ui shell with a collapsible sidebar, breadcrumbs, a
  ⌘K / Ctrl+K command palette (pages, live files and people, search, Ask, theme), light/dark/system themes, skip
  link, phone layout; Overview dashboard (KPIs, files by year, categories, file types with a table view,
  consistency flags, most active people and software); People directory; Help (operator guide); restyled search,
  file, person, software/device, Ask, study and login pages.
- Frontend tests: Vitest + Testing Library component tests (`apps/web/test`, run by `pnpm test`), Playwright UI
  flows and axe accessibility scans of every main page in light and dark mode; e2e reuse one signed-in session.
- **Link-analysis workspace (US-14 – US-19), `/graph`:**
  - Sigma.js (WebGL) + graphology.
  - Expand items, pin and hide.
  - Filters for link type, item type, generic values and a timeline.
  - Colour by type or group (Louvain); size by links or bridges (betweenness).
  - Shortest evidence paths between two items (bidirectional BFS, at most 6 hops).
  - Evidence and plain-English explanation of any link; export as PNG or JSON; a keyboard-accessible list view.
- **AI in the workspace:**
  - "Explain what I see": grounded GPT summary and group names, with a template fallback.
  - "Rank people for a question": a Jev judgment combined with links and evidence, weights fixed in code.
  - "Ask the graph": NL-to-SQL results loaded into the graph.
- **Identity review queue** (`/people/review`): analysts accept or reject uncertain merges. Verdicts
  (migration 004) override the model on the next `sg identities` run. ADR-010.
### Fixed
- Vercel deployments failed for the UI-redesign merge (production kept serving v1.0): the build runs the tests with
  `NODE_ENV=production`, where React has no `act`. Tests now always run in test mode, CI repeats them with
  `NODE_ENV=production`, and `pnpm repo:merge-ready` blocks merges until the Vercel deployment has succeeded.
- Chart toggle buttons got their capital letter only from CSS (wrong accessible name); charts were focusable
  while hidden from screen readers; sidebar group labels had low contrast (found by the new tests).
- A shell-wide `loading.tsx` made some list → detail navigations hang in production builds (Next.js 15.5);
  skeletons now live on detail pages only (found by the new e2e test).

## [1.0.0] — 2026-11-30
### Added
- Batch worker `sg`: Govdocs1 extraction (ExifTool, SHA-256, embedded dates), data profile, load, link engine with
  evidence, generic-value filter, consistency flags, identity resolution (blocking, Jev, constrained clustering),
  categorization, seeded evaluation sampling.
- Web app: search and filters, file/identity/hub pages, 2-hop graph with edge evidence and explanations, Ask
  (NL-to-SQL with five safety layers), user-study mode, login, health endpoint, rate limits, request ids.
- Evaluation harness with pre-registered thresholds, record/replay cache, regression gate, CI replay.
- Deployment on Vercel + Supabase (RLS, least-privilege roles).
### Changed
- Identity resolution v2 (code-stated name facts, initial-conflict rule, companion Noul) replaces v1 in production
  after error analysis; v1 results remain reported.
### Security
- exiftool-vendored 39 (argument-injection advisory); PostCSS override (path-traversal advisories).
