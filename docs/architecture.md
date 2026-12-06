# Architecture

![Architecture](../report/figures/architecture.png)

## Components and interfaces

| Component | Responsibility | Interface | Technology |
|---|---|---|---|
| `apps/worker` (`sg`) | Batch pipeline: extract, load, link, decide; evaluation sampling | CLI commands; writes PostgreSQL; `pipeline_runs` | Node.js 22, TypeScript, commander, exiftool-vendored |
| `packages/core` | Pure domain logic (no I/O): normalization, blocking, link rules, generic filter, flags, clustering, statistics | TypeScript functions, zod types | TypeScript, fast-check-tested |
| `packages/db` | Schema migrations, shared read queries, read-only executor, structured logging, run records | `getSql()`, `searchFiles()`, `neighborhood()`, `readonlyExecutor()` … | PostgreSQL 16 / Supabase, postgres.js, pino |
| `packages/ai` | Model adapters behind one interface; NL-to-SQL; explanations; record/replay cache; call log | `DecisionModel`, `ask()`, `explainEdge()`, `createModels()` | @typesafe-ai/sdk (Jev), openai, libpg-query |
| `apps/web` | Operator UI and JSON APIs: overview, search, file/person/hub pages, link-analysis workspace, investigations and saved cases, Ask, identity review queue, study mode; login | Pages `/`, `/search`, `/files/[id]`, `/people`, `/people/[id]`, `/people/review`, `/hubs/[type]/[id]`, `/graph`, `/investigations/*`, `/cases/[id]`, `/ask`, `/help`, `/study`. APIs `/api/search`, `/api/graph` (+ `expand`, `path`, `explain`, `leads`), `/api/edges/[id]`, `/api/scenarios/{leak,author,clues}`, `/api/cases`, `/api/identity-feedback`, `/api/ask`, `/api/study`, `/api/health` | Next.js 15 (App Router), React 19, Tailwind + shadcn/ui; Sigma.js (WebGL) for the workspace, Cytoscape.js for the small graph on each page; Vercel |

## Pipeline

```mermaid
flowchart LR
  Z[Govdocs1 zip] --> X[extract: ExifTool + SHA-256] --> J[(metadata.jsonl.gz)] --> L[load] --> K[link: hubs, duplicates, created_near, flags]
  K --> I[identities: blocking → Jev → truth table → cannot-link clustering] --> C[categorize: Jev Choice + companion Noul]
```

## Natural-language questions (defense in depth, ADR-006)

```mermaid
flowchart LR
  Q[Question] --> A{a: Jev screen}
  A -- refuse --> R1[refused]
  A --> B[b: GPT → SQL]
  B -- refuse --> R2[refused]
  B --> V{c: AST allowlist validator}
  V -- reject --> R3[blocked]
  V --> D[d: execute as sg_readonly, read-only, 3 s]
  D -- SQL error, once --> B
  D -- permission --> R4[blocked]
  D --> E[e: one-sentence summary] --> G{grounded in rows?}
  G -- yes --> O[answer + SQL + records]
  G -- no --> O2[deterministic summary + SQL + records]
```

## Data model

```mermaid
erDiagram
  files ||--o{ edges : "src (file→hub, file→file)"
  persons ||--o{ edges : "dst"
  software ||--o{ edges : "dst"
  devices ||--o{ edges : "dst"
  identities ||--o{ persons : "groups name variants"
  persons ||--o{ identity_decisions : "pair decisions"
  files ||--o{ flags : "consistency"
  pipeline_runs ||--o{ files : "run_id"
```

Analyst tables: `cases` (saved investigations: inputs, a snapshot of the results, summary and notes) and
`identity_feedback` (merge verdicts on pairs of normalized names; the next `sg identities` turns "same" into a
must-link and "different" into a cannot-link). Logging tables: `llm_calls`, `ask_log`, `search_log`; study:
`study_events`, `sus_responses`.
Model-generated SQL may only read the views `v_files`, `v_people`, `v_file_people`, `v_file_links`, `v_flags`.

## Web server

- **Login fails closed.** The middleware requires a signed session unless `AUTH_MODE=none`. An unset, empty or
  misspelled `AUTH_MODE` keeps login on, and the server logs a warning for it, for an empty `AUTH_USERS` and for an
  `AUTH_SECRET` shorter than 32 characters.
- **Route errors.** Every API route handler is wrapped in `withErrors` (`apps/web/src/lib/withErrors.ts`): an
  unexpected exception is logged with the request id, method and path, and the client gets a JSON 500
  `{ error, request_id }`. Input is validated with zod; graph node keys share one schema (`NodeKey` in `@sg/core`).
- **Model clients** take their keys and model names from `loadAiConfig`, the zod-validated configuration the worker
  and the evaluations use. Hosted, they call the models live. Locally, `AI_WEB_CACHE_DIR` (relative to the
  repository root) replays recorded calls; a question that was not recorded answers HTTP 503 with
  `code: "not_recorded"`.
- **Edge explanations** use the template unless `EDGE_EXPLANATIONS=llm` (and `OPENAI_API_KEY`) is set. A stored
  explanation from the other mode is not shown, and is rewritten in the configured mode the next time one is asked
  for.

## Design decisions

See [`adr/`](adr): hub-node graph (001), evidence on every edge (002), generic-value filter (003), identity
resolution with constrained clustering and v2 (004), one DecisionModel interface (005), NL-to-SQL defense in depth
(006), grounded generation (007), record/replay cache (008), worker outside serverless (009), link-analysis
workspace on Sigma.js (010), investigation scenarios (011).

## Investigations and cases (ADR-011)

- **Four playbooks:** leak trace, who wrote this, person footprint and tampering check, under `/investigations`.
- **Scoring:** the database supplies candidates (`packages/db/src/scenarios.ts`), and pure code in
  `packages/core/src/scenarios/` ranks them. Named weights, combined with a noisy-OR, so more evidence never lowers
  a score. Every lead lists the evidence behind it.
- **Dropped files:** a dropped file is parsed in the browser (hash, PDF, OOXML, EXIF). Only its metadata reaches the
  server.
- **AI:** GPT only writes the case summary. `groundingCheck` rejects unsupported names or numbers, and a template
  replaces rejected text.
- **Cases:** a saved case (`cases`, migration 005) is a snapshot of what the analyst saw, printable at
  `/cases/[id]/report`.

## Why Jev stays the default decision model

Jev did not beat the rule baselines on accuracy (identity v1 and v2, categories; see `docs/evaluation.md`). It stays
the default for three reasons: its probabilities send uncertain merges to the analyst review queue
(`/people/review`) instead of forcing a yes or no; a new kind of judgment needs one typed question in
`packages/ai/src/jev/questions.ts` rather than new hand-written rules; and it costs about $0.03 per 1,000 calls. The
main alternative is a rules-first hybrid: apply the rule baseline and ask Jev only where the rules are unsure. Every
system implements the same `DecisionModel` interface (ADR-005), so switching is `--model baseline` on the worker.

## Changes from the proposal

The report's Table F1 lists the same changes.

| Proposal | Delivered | Reason |
|---|---|---|
| Email headers (optional extension) | not done; on the roadmap (#40) | out of time; marked "if time allows" in the proposal |
| Cytoscape.js for the graph | Sigma.js (WebGL) for the link-analysis workspace; Cytoscape.js kept for the small graph on each page | the workspace shows hundreds of items; the page graphs are small (ADR-010) |
| Supabase Auth | signed-cookie login with configured accounts (`AUTH_USERS`); on unless `AUTH_MODE=none` | graders and study participants need accounts without email verification; no extra dependency |
| GPT as a fallback | GPT as a second adapter, evaluated side by side | the evaluation needs the comparison; GPT also writes SQL and text |
| Hand-labelled evaluation sets | two AI annotators, then every label verified by the author (after a blind spot-check of 30 agreed items); the explanation ratings and the fresh identity sample stay AI consensus | pre-annotation saved time; a person still checked every item; κ and the author's changes are reported |
| 100 randomly sampled links | 100 links stratified by rule (a floor of 8 per rule before a random cut to 100, which left 7–33 per rule), generic links left out; a weighted estimate is reported post hoc | small rules would otherwise get almost no links |
| AI-detected inconsistency flags | deterministic rules (dates after collection, version mismatches) | exact comparisons need no model; cheaper and testable |
| One identity design | v1 (pre-registered), then v2 after error analysis; v2 was developed on a separate development sample, scored on the same test sample as v1, and checked once on a fresh post-hoc sample (93.0% against 87.0% for the baseline) | v1 did not beat the rule baseline; the original test sample is no longer untouched for v2 |
| NL-to-SQL with a short description | five safety layers and their own evaluation | the proposal feedback asked for more detail and an evaluation |
| Explanation for each edge | on click, cached; template by default, GPT only with `EDGE_EXPLANATIONS=llm` | AI raters preferred the template |
| Standard file browser as study baseline | filterable metadata spreadsheet | a stronger, fairer baseline that exposes every field |
| User study with 3–5 people | 5 real participants, in sessions shorter than the written protocol; earlier AI-persona rounds are reported separately and labelled simulated | sessions lasted 5–10 min, not about 25; the comparison likely favours Shadowgraph (`docs/evaluation.md`) |
| Search, graph and Ask | also link analysis, four investigations, saved cases and a merge review queue | requested during development for analyst workflows; benchmarked post hoc |
| 20,000 files | 19,726 files (20 complete threads) | Govdocs1 threads hold ~985 files each |
