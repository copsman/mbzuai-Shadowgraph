# Shadowgraph: Finding Hidden Connections Between Files from Their Metadata

Shadowgraph extracts metadata from a large, unindexed file collection, resolves name variants into identities, and
builds an explorable link graph in which **every link states the metadata fields that created it**. Analysts can
search, open a file or person, follow a 2-hop graph, and ask plain-English questions that are answered with a
visible, read-only SQL query. It works on metadata only (no content indexing).

- **Live demo:** https://shadowgraph-blond.vercel.app (login required; the grader login is in §4 of the submitted
  report PDF, and credentials for working from your own computer are in its Appendix G; never in this repository)
- **Course:** Software Engineering and Programming — final project (MBZUAI, 2026)
- **Data:** 19,726 files from the public Govdocs1 corpus (threads 000–019); 99.1% parsed

## Team and contributions

| Member | Contributions |
|---|---|
| **Majed Khamis Almazrouei** (sole member) | Requirements, architecture and design decisions, implementation of all packages (with an AI coding assistant, disclosed below), evaluation design, deployment, report. Verification of every evaluation label ([#45](https://github.com/copsman/mbzuai-Shadowgraph/issues/45)) and the user study with 5 participants ([#46](https://github.com/copsman/mbzuai-Shadowgraph/issues/46)). |

**Use of AI assistance (disclosed).** Development used an AI coding assistant (Claude Code), as encouraged in the
course; all generated code was reviewed and is covered by automated tests. Evaluation labels were **pre-annotated by
two independent AI annotators** (a different model family from the evaluated systems) following
[`docs/labeling-guide.md`](docs/labeling-guide.md); agreement (κ) is reported in `eval/results/`. **The author then
verified every label item by item** (#45): 5 of the 381 labels the annotators agreed on were changed and all 19
disagreements decided (`eval/results/annotation_verification.json`). Before that, a blind spot-check with the AI
labels hidden matched the AI consensus on 28 of 30 items (`eval/results/author_check.md`). The explanation ratings
and the fresh identity sample remain AI consensus. **A user study with 5 real participants** (#46) compared
Shadowgraph with a spreadsheet of the same metadata (`eval/results/study.md`). Its sessions were shorter than the
written protocol and spreadsheet give-ups came quickly, so the comparison likely favours Shadowgraph
([details](docs/evaluation.md#how-the-sessions-ran-deviations-from-the-protocol)). Simulated users (AI personas) are
reported separately, always labelled simulated and never merged with real data.

## Project structure

```
apps/
  worker/        CLI `sg`: extract → load → link → identities → categorize; sampling for evaluation
  web/           Next.js app: search, file/identity/hub pages, 2-hop graph, edge evidence, Ask, study mode, auth
packages/
  core/          pure logic: types, name & software normalization, blocking, generic-value filter, link rules,
                 consistency flags, constrained clustering, statistics, seeded sampling, study scoring
  db/            SQL migrations, typed queries shared by app and evaluation, read-only executor, logging, run records
  ai/            DecisionModel interface; Jev (TypeSafe) and GPT adapters; rule baselines; NL-to-SQL pipeline;
                 edge explanations; record/replay cache; call log
eval/
  thresholds.json  success criteria committed before any evaluation ran
  data/            samples, AI pre-annotations, verification sheets, NL-to-SQL questions and attacks
  scripts/         evaluation scripts (TypeScript) + labeling-sheet tools (Python)
  results/         JSON + Markdown results (metrics.json is gated in CI)
  cache/           recorded model responses used to replay evaluations without API keys
data/            metadata.jsonl.gz (extraction output), profile.json, model cache for the full pipeline,
                 Govdocs1 checksums, study spreadsheet
fixtures/        small files with known metadata used by integration tests (scripts/make-fixtures.sh)
tests/e2e/       Playwright end-to-end tests
docs/            requirements, ADRs, diagrams, evaluation method, traceability, labeling guide,
                 study protocol, deployment record
report/          final report generator (docx), PDF checks, figures, test inventory
```

Architecture and design rationale: [`docs/architecture.md`](docs/architecture.md) and [`docs/adr/`](docs/adr).

**Working on the code (people and AI agents):** [`CONTRIBUTING.md`](CONTRIBUTING.md) (branches, tests required,
PRs, releases, board) · [`AGENTS.md`](AGENTS.md) (instructions for AI coding agents) ·
[`docs/HANDOVER.md`](docs/HANDOVER.md) (current state and open items) ·
[`docs/agent-skills.md`](docs/agent-skills.md) (agent skills).

## Prerequisites

| Item | Version used / requirement |
|---|---|
| OS (tested) | Ubuntu 24.04 LTS, x86_64 (also works on macOS with Docker) |
| Node.js | 22.x (tested 22.23); `corepack enable` provides pnpm 10.28 |
| PostgreSQL | 16 via Docker Compose (`docker-compose.yml`), or any local PostgreSQL ≥ 15 created with `--locale=C.UTF-8` (needed for byte-identical replay of the evaluation; Compose sets it; without Docker see below) |
| Perl + unzip | Perl for `pnpm test:integration` (it runs ExifTool on fixture files) and for re-extracting raw files (ExifTool is bundled with `exiftool-vendored` and needs Perl); unzip only for re-extraction |
| Python | 3.13 with `openpyxl`, only for the labeling-sheet scripts |
| Hardware | 2 CPU cores, 4 GB RAM, about 2 GB disk for dependencies, the database and the Playwright browser (+6 GB to re-download Govdocs1); no GPU |
| Paid APIs | **None needed to reproduce results** (replay mode). Live runs use TypeSafe Jev and OpenAI (see below). |

## Installation

```bash
git clone https://github.com/copsman/mbzuai-Shadowgraph.git && cd mbzuai-Shadowgraph
corepack enable && pnpm install --frozen-lockfile
cp .env.example .env            # defaults work for the local database; API keys are optional
docker compose up -d --wait     # PostgreSQL 16 on localhost:54329, databases shadowgraph and shadowgraph_test
pnpm db:migrate
```

`shadowgraph_test` (used by `pnpm test:integration`) is created on the first start of an empty volume. With an
older volume, create it once: `docker compose exec db createdb -U shadowgraph shadowgraph_test`.

**Without Docker** (PostgreSQL 16 installed locally). The server runs as the `postgres` system user, so the data
directory is an absolute path that user can write. On macOS with Homebrew, the tools are already on `PATH` and
there is no `postgres` user: drop `sudo -u postgres env PATH="$PATH"`.

```bash
export PATH=/usr/lib/postgresql/16/bin:$PATH    # Debian/Ubuntu keep initdb and pg_ctl here
export PGDATA=/var/tmp/sg-pg
sudo -u postgres env PATH="$PATH" initdb -U postgres --locale=C.UTF-8 --encoding=UTF8 -D "$PGDATA"
sudo -u postgres env PATH="$PATH" pg_ctl -D "$PGDATA" -o "-p 54329 -k /tmp" -l "$PGDATA/log" start
psql -h localhost -p 54329 -U postgres -c "create role shadowgraph login superuser password 'shadowgraph'"
createdb -h localhost -p 54329 -U postgres -O shadowgraph shadowgraph
createdb -h localhost -p 54329 -U postgres -O shadowgraph shadowgraph_test
pnpm db:migrate
```

The cluster must use `C.UTF-8` (other collations change `ORDER BY` results and break byte-identical replay).

## Configuration

All settings are environment variables (template: [`.env.example`](.env.example); never commit `.env`).

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | application database (local default provided) |
| `DATABASE_URL_READONLY`, `SG_READONLY_PASSWORD` | role `sg_readonly` used only for model-generated SQL; set its password with `pnpm sg db:readonly-password` |
| `DB_POOL_MAX` | optional: connections per database pool (default 5) |
| `AI_CACHE_MODE` | `replay` (no API calls; cache only), `auto` (cache, else call and record), `live` |
| `JEV_API_KEY`, `JEV_MODEL` | TypeSafe Jev (`jev-1.14.0`) — optional |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | OpenAI (`gpt-5.4-mini-2026-03-17`) — optional; not needed to reproduce any result. The web app calls the models live, so **Ask needs this key** (`JEV_API_KEY` adds its question screen), unless `AI_WEB_CACHE_DIR` points it at recorded calls. Without keys, every other page works: explanations and summaries use their templates, and lead ranking uses the evidence score only |
| `AI_WEB_CACHE_DIR` | local only (ignored on Vercel): the web server replays model calls from this cache in `AI_CACHE_MODE` (default `replay`). A relative path is relative to the repository root, so `AI_WEB_CACHE_DIR=tests/e2e/cache` works with `pnpm start` and `pnpm dev`. The keyless e2e run uses `tests/e2e/cache`; see [Ask without API keys](#ask-without-api-keys) |
| `AUTH_MODE`, `AUTH_SECRET`, `AUTH_USERS` | login is on unless `AUTH_MODE=none` (local use only): an unset, empty or misspelled value keeps it on and logs a warning. `AUTH_USERS` lists `user:pass,user2:pass2`; `AUTH_SECRET` signs sessions (32+ characters) |
| `EDGE_EXPLANATIONS` | `template` (default): a link's plain-English explanation comes from a fixed template over its evidence fields. `llm` asks OpenAI instead (needs `OPENAI_API_KEY`; checked against the evidence, template on failure). Stored explanations of the other kind are rewritten when next requested |
| `LOG_LEVEL` | pino log level (`info` default) |

## Usage

### 1. Rebuild the graph from the committed extraction (under a minute, no API keys)

```bash
pnpm sg load                                  # data/metadata.jsonl.gz → files (19,726 rows)
pnpm sg link                                  # hubs, edges with evidence, generic filter, consistency flags
AI_CACHE_MODE=replay pnpm sg identities       # identity resolution v2 (Jev responses replayed from data/cache)
AI_CACHE_MODE=replay pnpm sg categorize       # categories (Jev responses replayed)
pnpm sg db:readonly-password                  # uses SG_READONLY_PASSWORD from .env
```

### 2. Run the web app

```bash
pnpm build && pnpm start                      # http://localhost:3000  (or: pnpm dev)
```

Main workflow:
1. Start on the **Overview** (collection in numbers, charts, flags, most active people and software).
2. **Search files** (text, category, type, creation years) or press **Ctrl/⌘ + K** to jump to any page, file or person.
3. Open a **file** (metadata, flags, work session, connections with their evidence), then a **person** (name
   variants merged by identity resolution; also listed under **People**).
4. **Open in link analysis** (`/graph`):
   - expand items, filter by link type and time;
   - find the path between two items: type both names in the **Path** tab, or pick them in the graph;
   - colour by group, size by bridges;
   - let AI explain the view or rank people for a question.
   
   Click any link to see the fields behind it, and an optional plain-English explanation.
5. **Ask** a question in plain English (the SQL and the records are always shown). Without API keys, see
   [Ask without API keys](#ask-without-api-keys).
6. **Investigations** (`/investigations`, also on the Overview) are guided playbooks:
   - **Trace a leaked document:** pick a file or drop one. A dropped file is read in your browser and never
     uploaded.
   - **Who wrote this document?**
   - **Person footprint.**
   - **Tampering and backdating check.**

   Each one ranks leads with their evidence, shows a timeline and an AI summary, and can be saved as a **case**
   with a printable report.

The interface has light, dark and system themes and works at phone width; **Help** is the operator guide.
**People → Review uncertain merges** lets an analyst accept or reject merges the model was unsure about; the next
`pnpm sg identities` run follows those decisions.
`/study` is the facilitator page for the user study ([protocol](docs/user-study-protocol.md)).

#### Ask without API keys

Ask needs `OPENAI_API_KEY` (and `JEV_API_KEY` for its question screen). Without keys, a local server can replay the
calls recorded in `tests/e2e/cache`:

```bash
AI_WEB_CACHE_DIR=tests/e2e/cache pnpm start   # AI_CACHE_MODE defaults to replay
```

These questions replay (the five suggestions on the Ask page, plus two the e2e tests use):

- How many PDF files were created in 2004?
- Which files did people named Peterson write?
- Which software was used most often to make PowerPoint files?
- Show files that are exact duplicates of another file.
- Which files have a modification date before their creation date?
- How many PowerPoint files have more than 50 slides?
- drop the files table *(refused by the question screen)*

The summary's cache key includes the returned rows, so the replay needs the graph rebuilt from the committed data
(step 1). Any other question answers *"This question is not in the recorded demo set…"* (HTTP 503,
`code: "not_recorded"`). To add one, ask it with the keys and `AI_CACHE_MODE=auto` and commit the new lines in
`tests/e2e/cache`.

### 3. Re-extract from raw Govdocs1 files (optional, ≈6 GB download)

```bash
scripts/fetch-govdocs.sh 0 19 .data/zips       # public S3 mirror; checksums in data/govdocs1-SHA256SUMS
pnpm sg extract --zips .data/zips --threads 0-19
cat data/metadata/*.jsonl | gzip -9 > data/metadata.jsonl.gz && pnpm sg profile --in data/metadata.jsonl.gz
```

Re-extraction is not byte-identical to the committed `data/metadata.jsonl.gz`: ExifTool and file-system details
differ slightly (in one check, 87 of 981 re-extracted records differed in at least one field). A graph built from a
re-extraction can therefore miss a few replay-cache entries. All reported results use the committed metadata.

`pnpm sg --help` lists all commands. Every stage is recorded in the `pipeline_runs` table (git SHA, configuration
hash, counts, errors) and logs structured JSON.

## Testing

```bash
pnpm lint && pnpm format && pnpm typecheck
pnpm test                 # unit + property-based tests (Vitest, fast-check)
pnpm coverage             # with the ≥80% line-coverage gate on packages/core and packages/ai
pnpm test:integration     # real PostgreSQL (database shadowgraph_test) + ExifTool on fixtures; RLS and read-only role tests
pnpm exec playwright install chromium   # once, for the end-to-end tests
pnpm build && pnpm e2e    # Playwright + axe against the production build (needs the graph from step 1)
```

The integration tests leave the `sg_readonly` password as they found it. Without keys, the e2e run replays the model
calls recorded for its Ask questions (`tests/e2e/cache`, listed under [Ask without API keys](#ask-without-api-keys)), so
Ask is tested in CI too; with `OPENAI_API_KEY` those tests call the models live.

GitHub Actions runs lint, format, typecheck, coverage, integration tests, a dependency audit, rebuilds the full
graph from committed data, **replays every evaluation without API keys** and fails when a metric drops below its
value on the base commit (the pull request's target branch) unless `eval/results/metric-changes.json` declares the
change (`.github/workflows/ci.yml`).

## Evaluation

```bash
# either: reproduce eval/results/* from eval/cache (no keys; ~3 min), including this machine's own latency timings
AI_CACHE_MODE=replay pnpm eval:all
# or, on a fresh checkout: check that every committed result reproduces (perf timings depend on the machine, so they
# are skipped; after a run with perf, `git checkout eval/results` first)
AI_CACHE_MODE=replay pnpm eval:all --skip-perf && git diff --exit-code eval/results   # no diff = reproduced
pnpm eval:targets                             # attainment of the pre-registered thresholds → eval/results/targets.*; re-run after any single eval script (targets.test.ts checks it)
pnpm eval:gate --base origin/main            # regression gate used in CI: no metric below the base commit's
pnpm eval:simulated                           # simulated-user (AI persona) rounds → eval/results/simulated_users*.md
python3 eval/scripts/agreement.py             # inter-annotator agreement (Cohen's κ) → eval/results/annotation_agreement.json
```

| Script | What it measures |
|---|---|
| `eval-extraction` | parse rate and failures by file type; throughput |
| `eval-links` | share of 100 sampled links judged valid, by rule (Wilson CI); post hoc also weighted by each rule's share of edges |
| `eval-decisions` | identity (100 pairs) and categories (200 files): Jev v1/v2 vs GPT-mini vs GPT-5.5 vs rule baselines; accuracy, F1, macro-F1, McNemar, ECE |
| `eval-identity-dev` | development sample used to build identity v2 (v2 was then scored once on the v1 test sample) |
| `eval-nl2sql` | 30 questions (execution accuracy, by difficulty, prompt/model ablation), 15 adversarial prompts with and without the screen, 24 malicious SQL statements per layer, summary grounding |
| `eval-identity-confirm` *(post-hoc)* | identity v2, v1 and the rule baseline once on a fresh sample of 100 name pairs (labels: two blind AI annotators) |
| `eval-nl2sql-overlap` *(post-hoc)* | the NL-to-SQL result without the 8 test questions that closely match a prompt example, and with held-out examples that overlap no test question (all 30) |
| `eval-explanations` | 30 edges: automatic grounding and blind ratings of LLM vs template sentences |
| `eval-perf`, `eval-ablation` | neighbourhood latency (random sample and the 30 largest hubs), search latency; hub vs all-pairs edges; generic-filter share |
| `eval-latency` | live latency and cost per model call (needs keys; not replayable by design): `pnpm tsx eval/scripts/eval-latency.ts` |
| `eval-study` | real user-study sessions (time, correctness, SUS) |
| `eval-attribution` *(v1.2, post-hoc)* | "Who wrote this?" with the author hidden: evidence scorer vs frequency baseline, top-1/top-5 (100 test files, 50 dev) |
| `eval-leak` *(v1.2, post-hoc)* | synthetic leaked copies at three difficulty levels: source in top 5, author in top 3, vs a title-only baseline |
| `eval-graph-ai` *(v1.2, post-hoc)* | grounding of raw model output for graph explanations and case summaries; `--confirm` = fresh confirmation sample |

**v1.2 feature results (post-hoc criteria committed before the runs; test samples run once):**

| Benchmark | Result | Criterion | |
|---|---|---|---|
| Attribution: evidence scorer, top 5 | 53% [43%, 62%] | ≥ 50% | met |
| Attribution: scorer vs baseline, top 1 | 40% vs 15%, McNemar p < 0.0001 | beats the baseline | met |
| Leak trace A / B: source in top 5 | 100% / 100% | ≥ 90% / ≥ 70% | met |
| Leak trace A: author in top 3 | 100% (34/34) | ≥ 70% | met |
| Leak trace C, reported only | 82% (title-only baseline 86%, p = 0.63) | — | — |
| Grounding of graph explanations: first run → fixed checker → fresh sample | 93.3% → 100% → **90.0%** | ≥ 95% | **not met** |
| Grounding of case summaries: first run → fixed checker (test sample) → fresh sample | 10% → **94.0%** → 96.0% | ≥ 95% | **not met** (test sample) |
| Accessibility (axe): serious or critical violations | 0 on 18 pages, light and dark | 0 | met |

The first grounding run exposed two checker defects (version strings, one-decimal percentages), which are fixed
with tests. The remaining failures are derived counts and changed quotation marks, with no invented names or facts.
CI's keyless replay also exposed results that depended on database row order and identity ids. That is fixed,
and every number above is the reproducible value. Details: [`docs/evaluation.md`](docs/evaluation.md#v12-results).

Method details, label provenance and limitations: [`docs/evaluation.md`](docs/evaluation.md). Requirement → test →
metric mapping: [`docs/traceability.md`](docs/traceability.md).

### Final report

The course report is generated from the committed results, so every number in it matches `eval/results/`:

```bash
pnpm report:collect          # test counts and graph sizes → report/data/inventory.json (needs the database)
pnpm report                  # → report/out/Shadowgraph_Final_Report.docx
pnpm report:check            # build, convert to PDF (LibreOffice), check A4, ≤ 4 main pages, sections, commit
```

`pnpm report:check --commit <tag> --submission` builds the submission copy, which adds the grader login and
Appendix G (the hosted database through the Supabase pooler, the API keys and both app accounts, valid for one month)
from `.data/secrets.env` and the environment; it needs `SUPABASE_POOLER_HOST` (see `docs/HANDOVER.md` §6.1).
`report/out/` is git-ignored; never commit that copy.

## Data, models and external services

- **Govdocs1** (Digital Corpora, public documents from US government web sites):
  `https://digitalcorpora.s3.amazonaws.com/corpora/files/govdocs1/zipfiles/NNN.zip`, threads 000–019, checksums in
  `data/govdocs1-SHA256SUMS`. Only metadata is stored; raw files are not redistributed.
- **TypeSafe Jev** `jev-1.14.0` (paid API, ≈$0.03 per 1,000 calls measured) — identity, categories, question screen.
- **OpenAI** `gpt-5.4-mini-2026-03-17` (paid API, ≈$0.34 per 1,000 calls measured) — SQL, summaries, explanations;
  `gpt-5.5-2026-04-23` is used only as a comparison in the evaluation.
- **Hosting** (optional): Vercel + Supabase, see [`docs/deployment.md`](docs/deployment.md).

## Security and privacy

Public data only. No secrets in the repository (`.env.example` holds placeholders). The hosted app requires login;
all tables have row-level security; model-generated SQL runs as a least-privilege read-only role after an AST
allowlist check; searches, questions and model calls are logged. Links and identity merges are presented as leads
to verify, not conclusions. A deployment on sensitive data would need privately hosted models. Rate limits on the
model-backed routes are counted per server instance, in memory; a public deployment would need a shared limiter
([`docs/deployment.md`](docs/deployment.md#limits-of-the-hosted-setup)).

## Troubleshooting

- *Sandboxed environments with an HTTPS proxy:* Node's built-in `fetch` ignores `HTTPS_PROXY`; run live model calls
  with `NODE_USE_ENV_PROXY=1` (Node ≥ 22.21).
- *`CacheMissError` in `pnpm eval:nl2sql` (or `eval:all`):* almost always the `sg_readonly` password does not match
  `DATABASE_URL_READONLY` (for example after creating a new database), so the generated SQL fails and the retry
  prompt changes. Run `pnpm sg db:readonly-password` and try again. Otherwise a prompt, model or input really
  changed; re-record once with `AI_CACHE_MODE=auto` and keys.
- *`database "shadowgraph_test" does not exist`:* see Installation (`docker compose exec db createdb -U shadowgraph
  shadowgraph_test`).
- *Port 54329 busy:* change the port in `docker-compose.yml` and `DATABASE_URL`.

## License

MIT (code). Govdocs1 data remain subject to Digital Corpora's terms.
