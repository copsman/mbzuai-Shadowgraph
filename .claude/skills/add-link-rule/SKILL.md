---
name: add-link-rule
description: Add or change a kind of link (edge) between files and hub nodes (person, software, device, identity) in Shadowgraph. Use when a new metadata field should connect files, when changing the created_near time window, or when the generic-value filter hides or shows the wrong links.
---

# Adding a link rule

Read ADR-001 (hub-node graph), ADR-002 (evidence on every edge) and ADR-003 (generic-value filter) first.

## Invariants

- Files link to **hub nodes**, never to every other file sharing a value. File↔file edges exist only for
  `duplicate_of` (same SHA-256, star to the lowest id) and `created_near` (≤10 min, same context, chained in time
  order).
- **Every edge carries evidence:** `evidence = { fields: [{ file_id, field, value }], detail: {...} }`. The UI
  and the explanations only cite this.
- Generic values ("Administrator", agencies, very common software) produce edges with `generic = true`. They
  are hidden by default and shown with the toggle.
- The rule name is a lowercase snake_case string listed in the `edges.rule` comment in
  `packages/db/migrations/001_core_schema.sql`.

## Steps

1. Pure logic in `packages/core/src/links.ts` (`hubEdges`, `duplicateEdges`, `temporalEdges`) or a new function
   that returns `EdgeDraft[]`.
2. Unit tests in `packages/core/test/links.test.ts`: positive case, negative case, generic case, and evidence
   contents. Add a fast-check property for symmetry and ordering if relevant.
3. Wire it into `apps/worker/src/commands/link.ts`. Add new node types to the `src_type`/`dst_type` checks
   through a **new migration** (never edit an applied one).
4. Expose it to the UI if needed: `packages/db/src/queries.ts` (`neighborhood`, `edgeDetail`). Add an
   integration test in `packages/db/test/*.int.test.ts`.
5. Ablation: `pnpm eval:ablation` reports the edge count against all-pairs. Keep the graph linear.
6. Link validity is evaluated on a labelled sample (`eval-links`). A new rule needs its own sample, drawn with
   `pnpm sg sample` and labelled with the `ai-assisted-annotation` skill. Report it as post-hoc.
