# Traceability: requirement → implementation → tests → evaluation

| Req. | Implementation | Automated tests | Evaluation / metric |
|---|---|---|---|
| US-1 extraction | `apps/worker/src/commands/extract.ts`, `mapTags.ts`; `core/dates.ts` | `mapTags.test.ts`, `dates.test.ts` (incl. property), `pipeline.int.test.ts` | `eval-extraction`: parse rate 99.1% (target ≥90%) |
| US-2 links | `core/links.ts`, `worker/commands/link.ts` | `links.test.ts` (property: no link beyond window), `pipeline.int.test.ts` | `eval-links`: valid rate; `eval-ablation`: 78× fewer edges than all-pairs |
| US-3 evidence/explanations | `edges.evidence`; `ai/explain/explain.ts`; `Graph.tsx` edge panel | `grounding.test.ts`, `pipeline.test.ts` (explainEdge), e2e "graph API … evidence" | `eval-explanations`: grounded rate, rated-correct rate, preference |
| US-4 generic filter | `core/generic.ts`, `edges.generic`, UI toggle | `names.test.ts` (generic), `links.test.ts`, `pipeline.int.test.ts` (Administrator hidden) | `eval-ablation`: 32.6% of edges hidden |
| US-5 search & graph | `db/queries.ts` (`searchFiles`, `neighborhood`); web pages | e2e search/file/graph | `eval-perf`: neighbourhood p95 (target <500 ms) |
| US-6 identities | `core/identity.ts`, `core/unionFind.ts` (`constrainedClusters`), `ai/jev/*` | `identity.test.ts` (blocking property, v2 facts), `decisions.test.ts` (truth tables), contract tests | `eval-decisions`, `eval-identity-dev`: accuracy vs baseline, McNemar, ECE |
| US-7 categories | `ai/jev` categorize, `baselines.ts` | `decisions.test.ts`, contract tests | `eval-decisions`: accuracy, macro-F1 |
| US-8 questions | `ai/nl2sql/*`, `/api/ask`, Ask page | `pipeline.test.ts`, `validator.test.ts`, e2e Ask | `eval-nl2sql`: execution accuracy, ablation, grounding |
| US-9 safe questions | validator, `sg_readonly`, Jev screen | `validator.test.ts` (31 cases + properties), `readonly.int.test.ts`, e2e refusal | `eval-nl2sql`: adversarial neutralized, per-layer tests, writes = 0 |
| US-10 flags | `core/inconsistency.ts` | `links.test.ts` (flags), `pipeline.int.test.ts` | 216 flags; shown on file pages |
| US-11 login, logs, reproducibility | `apps/web/src/middleware.ts`, `lib/session.ts`; `pipeline_runs`, `llm_calls`, `ask_log`, `search_log`; `ai/cache.ts` | e2e login wall; `decisions.test.ts` (cache) | CI replays all evaluations without keys; `eval:gate` |
| US-12 application shell | `app/(app)/layout.tsx`, `components/shell/*` (sidebar, top bar, ⌘K palette, theme), `app/api/search` (`quickSearch`) | `apps/web/test/nav.test.ts`, `shell.test.tsx`, `api-search.test.ts`, `queries.int.test.ts`; e2e `ui.spec.ts` (sidebar, palette, theme, phone layout) | axe: 0 serious/critical violations on 10 pages, light and dark (e2e) |
| US-13 overview dashboard | `app/(app)/page.tsx`, `components/charts/BarChartCard.tsx`, `overviewStats` | `components.test.tsx` (chart ↔ table), `queries.int.test.ts` (overviewStats); e2e "overview …" | — |
| US-14 link-analysis workspace | `app/(app)/graph`, `components/graph/*` (Sigma.js), `lib/graph/analysis.ts`, `expandNodes`, `/api/graph/expand` | `graph-analysis.test.ts`, `graph-panels.test.tsx`, `graph-api.test.ts`, `graph.int.test.ts`; e2e `graph.spec.ts` | axe on `/graph` (light/dark) |
| US-15 path finding | `core/graph/paths.ts` (bidirectional BFS), `findPaths`, `/api/graph/path` | `paths.test.ts` (property: equals plain BFS), `graph.int.test.ts`; e2e "shortest evidence path" | — |
| US-16 communities & bridges | `lib/graph/analysis.ts` (Louvain, betweenness) | `graph-analysis.test.ts` | — |
| US-17 explain this graph | `ai/graph/explain.ts`, `subgraph`, `/api/graph/explain` | `graph.test.ts` (grounding, group names, fallback), `graph-api.test.ts`; e2e | grounding rate of graph summaries (PR6 benchmark) |
| US-18 lead ranking | `core/leads.ts` (`LEAD_WEIGHTS`), `jev` `leadRelevance` (`lead-v1`), `/api/graph/leads` | `leads.test.ts` (properties), `graph-api.test.ts`; e2e "rank people" | attribution benchmark (PR6) |
| US-19 identity review queue | migration 004, `reviewQueue`, `saveIdentityFeedback`, `core/identityFeedback.ts`, worker `resolveIdentities` | `identityFeedback.test.ts`, `graph.int.test.ts`, `graph-panels.test.tsx`; e2e "review queue" | — |
