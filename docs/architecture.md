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

Logging tables: `llm_calls`, `ask_log`, `search_log`; study: `study_events`, `sus_responses`.
Model-generated SQL may only read the views `v_files`, `v_people`, `v_file_people`, `v_file_links`, `v_flags`.

## Design decisions

See [`adr/`](adr): hub-node graph (001), evidence on every edge (002), generic-value filter (003), identity
resolution with constrained clustering and v2 (004), one DecisionModel interface (005), NL-to-SQL defense in depth
(006), grounded generation (007), record/replay cache (008), worker outside serverless (009), link-analysis
workspace on Sigma.js (010).

## Changes from the proposal

| Proposal | Delivered | Reason |
|---|---|---|
| Supabase Auth | signed-cookie login with demo accounts (`AUTH_USERS`) | graders and study participants need accounts without email verification; no extra dependency |
| GPT as fallback only | GPT implemented as a second adapter and evaluated side by side | gives the comparison the evaluation needs |
| One identity design | v1 (pre-registered) + v2 after error analysis, validated on a new held-out sample | v1 failed its target; v2 follows the TypeSafe guidance |
| Standard file browser as study baseline | filterable metadata spreadsheet | a stronger, fairer baseline that exposes every field |
| Explanation for each edge | lazy (on click) and cached; template default | the evaluation found raters preferred the concise template |
| Cytoscape.js for the graph | Sigma.js (WebGL) for the link-analysis workspace; Cytoscape.js kept for the small graph on each page | the workspace shows hundreds of items; the page graphs are small (ADR-010) |
| Hand-labelled evaluation sets | two AI annotators plus a blind author spot-check of a random sample and every disagreement | not enough time to label every item by hand; the spot-check measures how often the AI consensus is right |
| Email headers (extension) | not done | out of time; marked "if time allows" in the proposal |
| 20,000 files | 19,726 files (20 complete threads) | Govdocs1 threads hold ~985 files each |
