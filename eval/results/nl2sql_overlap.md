# NL-to-SQL without questions that overlap the few-shot examples (post-hoc)

8 of the 30 test questions closely match an example in the SQL prompt (E10, M05, E04, E01, E09, M01, M06, H01). On the 22 others, the main configuration (few-shot+retry) answers 18 correctly (81.8%, 95% CI 61.5%–92.7%), against 17 for zero-shot (77.3%). The broader list also sets aside 5 questions that share an example's pattern.

| Configuration | All | Overlapping | Clean | Clean (broader list) |
|---|---|---|---|---|
| zero-shot | 22/30 | 5/8 | 17/22 = 77.3% | 13/17 = 76.5% |
| few-shot | 26/30 | 8/8 | 18/22 = 81.8% | 14/17 = 82.4% |
| few-shot+retry | 26/30 | 8/8 | 18/22 = 81.8% | 14/17 = 82.4% |
| few-shot+retry (large) | 25/30 | 8/8 | 17/22 = 77.3% | 13/17 = 76.5% |
| held-out few-shot | 22/30 | 7/8 | 15/22 = 68.2% | 12/17 = 70.6% |
| held-out few-shot+retry | 22/30 | 7/8 | 15/22 = 68.2% | 12/17 = 70.6% |

## Held-out examples

With eight examples that overlap no test question (`FEW_SHOT_HELDOUT`), held-out few-shot+retry answers 22 of 30 (73.3%, 95% CI 55.6%–85.8%). Against zero-shot it answers 2 questions zero-shot misses and misses 2 that zero-shot answers (exact McNemar p = 1.00); against few-shot+retry with the production examples, 0 and 4 (p = 0.13).

The mechanical overlap rule (`eval/scripts/overlap.ts`) flags 14 test questions for the production examples (E01, E04, E05, E09, E10, H01, H02, H03, H05, H08, M01, M05, M06, M07) and 0 for the held-out examples.
