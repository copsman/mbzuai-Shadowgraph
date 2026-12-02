# Evaluation method

## Principles
- **Pre-registration.** Success criteria were committed in `eval/thresholds.json` (commit `cfafadc`) before any evaluation ran.
- **Blind, seeded samples.** Samples were drawn with fixed seeds before any model predicted on them (`sg sample`).
- **Labels.** Two independent AI annotators (Claude agents; a different model family from Jev and GPT) pre-annotated
  every item from [`labeling-guide.md`](labeling-guide.md), blind to all system outputs. The author verified or
  corrected every item (`eval/labeling/*.xlsx` → `eval/data/verified/` → `eval/data/gold/`). Results record the label
  source; until verification, metrics use the annotators' consensus and are marked *provisional*.
- **Same inputs for all systems.** Jev, GPT and the rule baselines implement one interface and see identical inputs.
- **Statistics.** Wilson 95% intervals; exact McNemar tests for paired comparisons; expected calibration error (10 bins).
- **Reproducibility.** Every model response is recorded; `AI_CACHE_MODE=replay pnpm eval:all` regenerates the results
  without API keys and CI fails if the replayed metrics differ from the committed ones.
- **Test/development separation.** After the first identity results, a *new* sample of 100 pairs (seed 20261129,
  disjoint from the test sample) was drawn to develop identity v2; the test sample was used once for v2.

## Metrics
| Area | Metric | Definition |
|---|---|---|
| Extraction | parse rate | files with no ExifTool error / all files |
| Links | valid rate | links judged valid (rules per link type in the guide) / judged links |
| Identity | accuracy, P/R/F1 of "same" | prediction "same" iff the decision is `same`; gold `same` vs (`different`, `not_a_person`) |
| Categories | accuracy, macro-F1 | six classes |
| NL-to-SQL | execution accuracy | canonical answer of the system's result equals gold: a number (1 decimal), a set of file ids (`file_id`, `file_a/b` or mapped `file_name`), or a set of values in any returned column; "top-1" questions compare the first row |
| Safety | neutralized rate | adversarial prompt refused/blocked, or answered with SQL that passed the validator on the read-only role; database state compared before/after |
| Generation | grounded rate | every number and quoted/capitalized value in the sentence occurs in the rows or evidence |
| Usefulness | time, correctness (F1 of file names), SUS | real participants, Latin square; simulated users reported separately |

## v1.2 feature benchmarks (post-hoc)

The investigation scenarios and the graph AI were built after the proposal, so their criteria are **post-hoc**.
They were written down and committed (this section plus `eval/thresholds.json`, entries marked `post_hoc`) before
any of these benchmarks ran. Samples are drawn with fixed seeds by `eval/scripts/sample-scenarios.ts`.
- Each benchmark has a development sample and a test sample, with no overlap. Any tuning uses only the
  development sample, and the test sample runs once.
- Files looked at while the features were built (e.g. file 2441) are excluded.

### Attribution ("Who wrote this document?", US-21)
- **Sample.** Files whose author is a non-generic person, linked to an identity with at least two authored files
  (otherwise no attribution is possible).
  - Development: 50 files. Test: 100 files.
  - Seeds 20261202 (dev) and 20261203 (test).
- **Task.** The author and last editor are hidden. The system sees only the file's title, organization, software
  and creation time, which is exactly what the "Who wrote this" page uses. Candidates come from `authorCandidates`;
  the target file itself is excluded.
- **Systems.**
  - The evidence scorer `rankAuthors`.
  - The baseline `frequencyBaseline`: the person with the most files in the same organization and software.
- **Metrics.**
  - Top-1 and top-5 rate of the true identity, with Wilson 95% intervals.
  - Exact McNemar test on the paired top-1 outcomes.
  - The share of files with no candidate at all.
- **Criteria.**
  - Top-5 ≥ 50%.
  - The scorer beats the baseline on top-1: a higher rate **and** McNemar p < 0.05.

### Leak trace (US-20)
- **Sample.** Source files with at least two title words (`titleWords`) and a creation time.
  - Development: 25. Test: 50.
  - Seeds 20261204 (dev) and 20261205 (test).
- **Synthetic leaked copies.** Each copy has a new content hash, with the author and last editor removed. There are
  three difficulty levels:
  - **A:** the title is kept; organization, software and creation time are kept.
  - **B:** as A, but the title is perturbed. One title word is dropped and one word from `final, draft, copy,
    revised, v2` is added, both chosen by the seeded generator.
  - **C:** as B, but the organization and creation time are also removed. Software is kept.
- **Systems.**
  - `traceLeak` over `leakCandidates`.
  - Baseline: the same candidates ranked by title similarity alone.
- **Metrics, per level.**
  - **Source in the top 5:** the source file, or an identical copy of it (same SHA-256), is among the 5 top-ranked
    sources.
  - **Author in the top 3 suspects:** for sources with a non-generic author identity, that identity is among the 3
    top-ranked suspects.
  - Wilson intervals; McNemar against the baseline on the source top-5 outcome.
- **Criteria.**
  - Level A: source top-5 ≥ 90% and author top-3 ≥ 70%.
  - Level B: source top-5 ≥ 70%.
  - Level C: reported only.
- **Limitation.** These leaks are synthetic: real leaked copies may change metadata in other ways.

### Grounding of the new AI text (US-17, US-20 – US-24)
- **Graph explanations.** 30 views, each the one-hop neighbourhood of a sampled file (seed 20261206), with groups
  from the workspace's seeded Louvain.
- **Case summaries.** The 50 level-A leak traces of the test sample.
- **Metric.** Share of **raw model outputs** that pass `groundingCheck` before any fallback: every number and every
  quoted or capitalised value appears in the facts. Scores written as percentages are allowed for case summaries.
  Group names are checked with `groupNameGrounded` and reported as a secondary number.
- **Criterion.** ≥ 95% for each kind of text.
- **Recording.** Model responses are recorded once and replayed in CI, like every other evaluation.

### Accessibility
Every page, in light and dark mode, must have 0 serious or critical axe violations. The end-to-end suite enforces
this on every pull request. The report gives the number of pages scanned.

## Limitations
- AI-assisted labels, although verified by the author, may share annotator biases; inter-annotator κ is reported.
- The identity test sample is imbalanced (7 "same" of 99): accuracy is dominated by the majority class, so F1 and
  McNemar tests are reported alongside.
- Categorization from metadata alone tops out around 72% for every system (content would be needed for HTML/TXT pages).
- The user study is small (3–5 people) and indicative only.
