# ADR-010: Link-analysis workspace — Sigma.js in the browser, paths and facts on the server, AI on top

**Status:** accepted · **Requirements:** US-14 – US-19

**Context.**
- **What analysts need:** an interactive graph (expand, filter by link type and time, see groups and bridges,
  find how two items connect) plus AI help that stays checkable.
- **Data limits:** the full graph (19,726 files, about 20k stored edges, hubs with up to 900 files) is too large to
  send to the browser, and a 2-hop neighbourhood already reaches hundreds of items.

**Decision.**
- **Rendering:**
  - Sigma.js 3 (WebGL) + graphology in the browser. Sigma 4 was tried; its settings API changed completely, so
    the stable 3.x line is pinned.
  - Nodes are added incrementally next to a neighbour, then laid out with ForceAtlas2 + noverlap; pinned nodes
    stay put.
- **Browser analytics, on the visible graph only:**
  - Louvain communities with a seeded RNG, so colours do not change between renders;
  - degree and normalised betweenness ("bridges");
  - filters (link type, node type, generic values, timeline on embedded creation dates).
  
  These are pure functions in `apps/web/src/lib/graph/analysis.ts`, unit-tested.
- **Server-side:**
  - Expansion (`expandNodes`) with a cap and a "+N not loaded" count.
  - Paths (`findPaths`): bidirectional BFS in `@sg/core` with lazy, batched neighbour queries, at most 6 hops and a
    visit budget. Generic links are excluded by default, and name variants of one person are joined.
- **AI:**
  - **Explain this graph.** The server re-reads the visible nodes and links from the database (it never trusts
    labels sent by the browser) and builds bounded facts. GPT writes a summary and group names from those facts
    only; `groundingCheck` and a group-name word check fall back to a template.
  - **Lead ranking.** Jev gives one judgment per candidate; the weights live in `@sg/core` (`LEAD_WEIGHTS`), and
    the ranking falls back to code only.
  - **Ask the graph** reuses the NL-to-SQL pipeline and loads the returned files.
- **Human in the loop:**
  - Review-band identity pairs are accepted or rejected in `/people/review`.
  - Verdicts are stored by `name_norm`, which is stable across rebuilds (`identity_feedback`, migration 004).
  - The next `sg identities` run turns them into must-link / cannot-link constraints that override the model.

**Consequences.**
- Every view stays small and fast, and every AI sentence or ranking is either checked against data or replaced.
- Evaluations run on a database without feedback rows, so human verdicts never leak into the reported metrics.
- The canvas is not readable by screen readers, so a **List** tab gives the same items as keyboard-accessible
  buttons.

**Alternatives.**
- Cytoscape.js (the v1.0 view): canvas 2D, slower beyond a few hundred elements, fewer analytics.
- A graph database for paths: rejected (ADR-001) — PostgreSQL with batched BFS answers ≤6-hop questions in
  milliseconds at this scale.
- Server-side communities: rejected because groups should describe what the analyst sees, not the whole graph.
