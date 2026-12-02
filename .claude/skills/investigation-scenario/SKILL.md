---
name: investigation-scenario
description: Add or change a guided investigation scenario (leaked-document trace, who wrote this, person footprint, tampering/backdating check) — pure scoring in @sg/core, SQL in @sg/db, wizard UI, grounded AI case summary, saved cases and printable report, plus its benchmark. Use for anything under /investigations or /cases.
---

# Investigation scenarios

A scenario is a guided playbook for an operator. It takes an input (a file, a dropped file, a person, an
organization), runs a series of evidence steps, and ends with:
- ranked leads, each with its evidence items;
- a timeline;
- an "Open in Link analysis" action;
- a grounded AI summary;
- **Save case** and a printable report.

## Layers

| Layer | Location | Notes |
|---|---|---|
| Scoring (pure) | `packages/core/src/scenarios/<name>.ts` | Transparent weighted evidence score; weights are named constants; every lead keeps its evidence list. |
| SQL | `packages/db/src/scenarios.ts` | Parameterised. Uses indexes (`pg_trgm` for similar titles). Generic values are excluded unless asked for. |
| API | `apps/web/src/app/api/scenarios/<name>/route.ts` | zod input, login required, logged. |
| UI | `apps/web/src/app/(app)/investigations/<name>/`, `components/scenarios/` | Shared `LeadList`, `Timeline`, `SummaryCard`, `SaveCaseButton`; graph link. Add the scenario to `components/scenarios/catalog.ts`. |
| AI | `packages/ai/src/scenarios/summary.ts` (`CASE_SUMMARY_PROMPT_VERSION`) | Summary checked with `groundingCheck`, template fallback. Jev judgments only through `questions.ts` (skill `jev-questions`). |
| Cases | `cases` table (migration 005), `/cases/[id]`, `/cases/[id]/report` | The case stores a snapshot of the results; the view must survive malformed snapshots. Report uses print CSS. |

## Dropped files (leak trace)

Read the file **in the browser**:
- SHA-256 via `crypto.subtle.digest`;
- PDF Info dictionary (pdf-lib);
- OOXML `docProps/core.xml` + `app.xml` (JSZip);
- EXIF (exifr).

The code is in `apps/web/src/lib/readDroppedFile.ts`, and the pure parsers are in `core/scenarios/fileMeta.ts`.
Send only the extracted metadata to the server and never upload the file. Test the parsers with small fixtures
in `fixtures/`. `dropped-file.test.ts` runs in the Node environment because jsdom's `Blob` lacks
`arrayBuffer()`.

## Scoring rules learned the hard way

- Combine evidence with noisy-OR (`noisyOr` in `evidence.ts`). One `EvidenceBoard` entry per kind and ref, so
  the same fact cannot be counted twice.
- Count a person once per role with their **strongest** source, and say how many sources there were. Several
  copies of one document are not independent evidence. Compounding them pushed scores to 100.
- Leads are suggestions to verify. The UI says so, and the score is shown out of 100 with its evidence.

## Tests and evaluation (required)

- **Unit:** the scoring function (weights, ties, missing fields, generic values) with `it.each` and a property
  that adding evidence never lowers a lead's score.
- **Integration:** the scenario SQL on fixture rows.
- **e2e:** the full wizard flow, the dropped-file path, save case → report, and an axe scan.
- **Benchmark** (post-hoc, skill `run-evaluations`):
  - attribution: hide the author of 100 files and measure top-1/top-5 against a frequency baseline;
  - leak trace: 50 synthetic leaks with a perturbed title, a new SHA and no author.
