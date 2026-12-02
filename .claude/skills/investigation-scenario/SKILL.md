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
| UI | `apps/web/src/app/investigations/<name>/`, `components/scenarios/` | Wizard steps, evidence chips, timeline, graph link. |
| AI | `packages/ai/src/graph/*` | Summary checked with `groundingCheck`. Jev judgments only through `questions.ts` (skill `jev-questions`). |
| Cases | `cases` table (migration 004), `/cases/[id]`, `/cases/[id]/report` | Report uses print CSS. |

## Dropped files (leak trace)

Read the file **in the browser**:
- SHA-256 via `crypto.subtle.digest`;
- PDF Info dictionary (pdf-lib);
- OOXML `docProps/core.xml` + `app.xml` (JSZip);
- EXIF (exifr).

Send only the extracted metadata to the server and never upload the file. Test the parsers with small
fixtures in `fixtures/`.

## Tests and evaluation (required)

- **Unit:** the scoring function (weights, ties, missing fields, generic values) with `it.each` and a property
  that adding evidence never lowers a lead's score.
- **Integration:** the scenario SQL on fixture rows.
- **e2e:** the full wizard flow, the dropped-file path, save case → report, and an axe scan.
- **Benchmark** (post-hoc, skill `run-evaluations`):
  - attribution: hide the author of 100 files and measure top-1/top-5 against a frequency baseline;
  - leak trace: 50 synthetic leaks with a perturbed title, a new SHA and no author.
