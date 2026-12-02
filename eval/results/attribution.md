# Attribution benchmark (test sample, post-hoc)

"Who wrote this document?" with the author hidden. n = 100 files (seed 20261203).
1.0% of the files had no candidate at all.

| System | Correct | Rate [95% CI] |
|---|---|---|
| Evidence scorer, top-1 | 40/100 | 40.0% [30.9%, 49.8%] |
| Evidence scorer, top-5 | 54/100 | 54.0% [44.3%, 63.4%] |
| Frequency baseline, top-1 | 15/100 | 15.0% [9.3%, 23.3%] |
| Frequency baseline, top-5 | 32/100 | 32.0% [23.7%, 41.7%] |

Top-1, paired: scorer only 25, baseline only 0; exact McNemar p < 0.0001.
Criterion "beats the baseline on top-1" (higher rate and p < 0.05): **met**.
