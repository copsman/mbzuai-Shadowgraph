# ADR-001: Hub-node graph instead of file-to-file links

**Status:** accepted · **Requirement:** US-2

**Context.** Two files "belong together" when they share an author, a last editor, an authoring tool or a camera.
Linking every pair of files that share a value grows quadratically: popular values (e.g. "Microsoft Word 10")
connect thousands of files.

**Decision.** Files link to hub nodes (person, software, device). Shared-file relations are derived by 2-hop
traversal. Direct file↔file edges are created only for exact duplicates (same SHA-256, star-linked to the lowest
id) and for files created ≤10 minutes apart in the same context (same device; same non-generic software; or
generic software plus the same non-generic author), chained in time order so busy contexts stay linear.

**Consequences.** 19,569 stored edges instead of 1,531,956 all-pairs links (78× fewer; `eval/results/ablation.json`).
Neighbourhood queries stay small (p95 4 ms locally; 13 ms for the largest hubs; `eval/results/perf.md`). The UI must traverse two hops to show co-authored files.

**Alternatives.** All-pairs links (rejected: size, unreadable graphs); a graph database (rejected: PostgreSQL with
two indexes suffices at this scale and keeps one stack).

**Schema note: one polymorphic `edges` table without foreign keys.** `edges` stores every link as
`(src_type, src_id, dst_type, dst_id, rule)`, so all rules share two indexes and one evidence format. PostgreSQL
cannot put a foreign key on a column that points to one of five tables, so the database does not check that an edge's
endpoints exist; a `check` constraint only limits the types. Integrity comes from the worker instead:
`writeGraph` (`packages/db/src/pipeline.ts`) truncates and rewrites the hubs and edges in one transaction, an edge
that names an unknown hub aborts it, and the previous graph stays. The web app never inserts or deletes edges; it only updates their cached explanation columns (ADR-009).
*Alternative:* one table per edge kind with real foreign keys (rejected: seven tables and a `UNION` in every
neighbourhood and path query); a trigger that checks endpoints on insert (rejected: the graph is only ever rewritten
as a whole, inside one transaction).
