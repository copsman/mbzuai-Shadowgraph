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

## Limitations
- AI-assisted labels, although verified by the author, may share annotator biases; inter-annotator κ is reported.
- The identity test sample is imbalanced (7 "same" of 99): accuracy is dominated by the majority class, so F1 and
  McNemar tests are reported alongside.
- Categorization from metadata alone tops out around 72% for every system (content would be needed for HTML/TXT pages).
- The user study is small (3–5 people) and indicative only.
