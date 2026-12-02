# Requirements and user stories

Primary users: investigators and analysts in security, audit and records management who receive a large,
unindexed collection of files and must answer *"who produced these files, and which of them belong together?"*

Each story has acceptance criteria (AC) that map to automated tests and evaluation metrics
(full matrix: [traceability.md](traceability.md)). Priority follows the proposal: **M** must-have,
**S** should-have, **N** nice-to-have.

| ID | Pri | User story | Acceptance criteria |
|---|---|---|---|
| US-1 | M | As an analyst, I want metadata extracted from every file in a large collection so that I can work without opening content. | AC1 ≥90% of 20,000 Govdocs1 files parse without error; AC2 failures are logged by file type; AC3 dates come from embedded metadata, never filesystem times; AC4 a SHA-256 is stored per file; AC5 the job is resumable and idempotent. |
| US-2 | M | As an analyst, I want files linked to the people, software and devices behind them so that I can see who produced what. | AC1 files connect to hub nodes (person, software, device), not to every other file; AC2 file↔file links only for exact duplicates or creation ≤10 min apart on the same device/software; AC3 ≥80% of 100 sampled links judged valid. |
| US-3 | M | As an analyst, I want every link to state why it exists so that I can verify findings rather than trust them. | AC1 every edge stores the fields and values that created it; AC2 clicking an edge shows those fields; AC3 explanations only cite values present in the evidence. |
| US-4 | M | As an analyst, I want generic values ("Administrator", "User", common software) ignored by default so that they do not flood the graph, but I want to turn them back on when metadata may have been altered. | AC1 generic values are detected by stoplist + frequency; AC2 generic links are hidden by default; AC3 a toggle shows them. |
| US-5 | M | As an analyst, I want to search and filter files and open a 2-hop neighbourhood graph of a file or person. | AC1 full-text search over name/title/author/software; AC2 category and type filters; AC3 graph shows the 2-hop neighbourhood, not the whole graph; AC4 p95 neighbourhood query <500 ms. |
| US-6 | S | As an analyst, I want name variants ("jsmith", "J. Smith", "John Smith") resolved to one identity with a profile page. | AC1 blocking compares only names sharing a normalized surname or initial; AC2 ≥75% accuracy on 100 labeled pairs and better than a string-similarity baseline; AC3 profile lists aliases and files. |
| US-7 | S | As an analyst, I want each file given a broad category (report, form, dataset, presentation, image, other) from its metadata. | AC1 ≥75% accuracy on 200 labeled files and better than a rule baseline; AC2 category filter in the UI. |
| US-8 | N | As an analyst, I want to ask plain-English questions and get back the matching records. | AC1 the generated SQL and the returned records are always shown; AC2 ≥70% execution accuracy on 30 questions; AC3 the one-sentence summary only states facts present in the returned rows. |
| US-9 | N | As an operator, I want the question feature to be unable to change or leak data. | AC1 100% of adversarial prompts blocked; AC2 zero write statements executed; AC3 the layer that blocked each attempt is logged. |
| US-10 | N | As an analyst, I want inconsistent metadata flagged (e.g. modified before created). | AC1 rule-based date checks; AC2 flags shown on the file page. |
| US-11 | M | As an operator, I want logins, logs and reproducible runs. | AC1 hosted app requires login; AC2 every pipeline stage, model call, question and search is logged; AC3 evaluation results reproduce from the committed cache without API keys. |

### v1.1 additions (tracked as GitHub issues #12–#24; acceptance criteria in each issue)

| ID | Priority | Story (short) | Issue |
|---|---|---|---|
| US-12 | M | Modern application shell any operator can navigate (sidebar, ⌘K, light/dark, accessible) | #12 |
| US-13 | S | Overview dashboard | #13 |
| US-14 | M | Link-analysis workspace | #14 |
| US-15 | S | Path finding between two entities | #15 |
| US-16 | S | Communities and key brokers | #16 |
| US-17 | S | AI: explain the visible graph (grounded) | #17 |
| US-18 | S | AI: rank leads for a case | #18 |
| US-19 | C | Identity review queue (human in the loop) | #19 |
| US-20 | M | Scenario: trace a leaked document | #20 |
| US-21 | S | Scenario: who wrote this document? | #21 |
| US-22 | S | Scenario: person footprint | #22 |
| US-23 | C | Scenario: tampering and backdating check | #23 |
| US-24 | S | Save a case and print a report | #24 |

Non-functional requirements: public data only; no secrets in the repository; model calls replayable offline;
edges presented as leads to verify, not conclusions; the system works on metadata only (no content indexing).
