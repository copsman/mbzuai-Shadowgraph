# NL-to-SQL without questions that overlap the few-shot examples (post-hoc)

8 of the 30 test questions closely match an example in the SQL prompt (E10, M05, E04, E01, E09, M01, M06, H01). On the 22 others, the main configuration (few-shot+retry) answers 18 correctly (81.8%, 95% CI 61.5%–92.7%), against 17 for zero-shot (77.3%). The broader list also sets aside 5 questions that share an example's pattern.

| Configuration | All | Overlapping | Clean | Clean (broader list) |
|---|---|---|---|---|
| zero-shot | 22/30 | 5/8 | 17/22 = 77.3% | 13/17 = 76.5% |
| few-shot | 26/30 | 8/8 | 18/22 = 81.8% | 14/17 = 82.4% |
| few-shot+retry | 26/30 | 8/8 | 18/22 = 81.8% | 14/17 = 82.4% |
| few-shot+retry (large) | 25/30 | 8/8 | 17/22 = 77.3% | 13/17 = 76.5% |
