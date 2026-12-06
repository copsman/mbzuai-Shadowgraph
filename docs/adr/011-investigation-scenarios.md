# ADR-011: Investigation scenarios — transparent evidence scores in code, cases as snapshots, files read in the browser

**Status:** accepted · **Requirements:** US-20 – US-24

**Context.**
- **What operators asked for:** ready playbooks for questions they ask again and again, not only a graph to
  explore. Four were chosen:
  - **leak trace:** where did a leaked copy come from, and who is behind the source?
  - **who wrote this:** who is the likely author of a file whose author field is empty or generic?
  - **person footprint:** what did one person produce, when, and with whom?
  - **tampering check:** which files have metadata that contradicts itself (for example, created after the
    collection date)?
- **Every answer is a lead to check, not a verdict.** So each result must show why it ranks where it does.
- **The leaked file may be sensitive.** It must not leave the analyst's browser.

**Decision.**
- **Scoring lives in pure code** (`packages/core/src/scenarios/*`):
  - Weights are named constants (`LEAK_WEIGHTS`, `AUTHOR_WEIGHTS`, `TAMPER_WEIGHTS`, `ROLE_FACTOR`).
  - Evidence items combine with a noisy-OR, score = 1 − Π(1 − wᵢ) (`noisyOr` in `evidence.ts`). A score stays in
    [0, 1], never drops when evidence is added (a property test checks this), and one strong item, such as an
    identical hash, outweighs many weak ones.
  - An `EvidenceBoard` keeps one entry per kind and reference, so the same fact cannot be counted twice. A person
    counts once per role, with their strongest source.
  - Every lead keeps its evidence list, and the UI shows it next to the score.
- **The database supplies candidates; code decides.** `packages/db/src/scenarios.ts` holds parameterised queries,
  using a `pg_trgm` index for similar titles. Generic values are excluded unless asked for.
- **A dropped file is read in the browser only:**
  - SHA-256 via Web Crypto;
  - the PDF Info dictionary (pdf-lib);
  - OOXML core and app properties (JSZip);
  - EXIF (exifr).

  Only the extracted metadata is sent to the server (`apps/web/src/lib/readDroppedFile.ts`, parsers in
  `core/scenarios/fileMeta.ts`).
- **AI only summarizes.** GPT writes a case summary from the computed leads (`packages/ai/src/scenarios/summary.ts`,
  versioned prompt). `groundingCheck` rejects any name or number that is not in the facts, and a template replaces
  rejected text. No model changes a score.
- **Cases are snapshots.** Save case stores the inputs, the results as they were shown, the summary and the
  analyst's notes in `cases` (migration 005). A later graph rebuild does not change a saved case.
  `/cases/[id]/report` prints it, and the view tolerates malformed snapshots.

**Consequences.**
- A reviewer can recompute every score by hand from the listed evidence and the constants.
- The two benchmarkable scenarios have post-hoc benchmarks with baselines (`docs/evaluation.md`, report Table 2):
  - attribution: top-1 40% against 15% for a frequency baseline;
  - leak trace: the source is in the top five in every case at levels A and B. At level C, the title-only baseline
    (86%) scored above the scorer (82%; McNemar p = 0.63), which is reported as is.
- Weights were set by hand on development samples, not learned. A learned ranker could do better, but it would be
  harder to explain, and it would need labelled cases that do not exist yet.
- Footprint and tampering have unit and end-to-end tests but no accuracy benchmark, because there is no ground
  truth for them in Govdocs1.

**Alternatives.**
- **Ask Jev or GPT to rank leads directly:** rejected. The ranking could not be explained or recomputed, and
  model-ranked results would make the benchmarks depend on the prompt. A Jev re-rank of "who wrote this" was
  planned and cut first when time ran short.
- **Upload the dropped file and parse it on the server with ExifTool:** rejected, because the file may be
  sensitive. The browser parsers cover the formats that matter for the leak scenario.
- **Store only a case's inputs and re-run them on open:** rejected, because a rebuilt graph would silently change
  what the analyst saw and saved.
