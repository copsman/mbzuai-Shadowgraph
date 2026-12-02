# Attribution benchmark (development sample, post-hoc)

"Who wrote this document?" with the author hidden. n = 50 files (seed 20261202).
0.0% of the files had no candidate at all.

| System | Correct | Rate [95% CI] |
|---|---|---|
| Evidence scorer, top-1 | 24/50 | 48.0% [34.8%, 61.5%] |
| Evidence scorer, top-5 | 32/50 | 64.0% [50.1%, 75.9%] |
| Frequency baseline, top-1 | 10/50 | 20.0% [11.2%, 33.0%] |
| Frequency baseline, top-5 | 15/50 | 30.0% [19.1%, 43.8%] |

Top-1, paired: scorer only 14, baseline only 0; exact McNemar p = 0.0001.
Criterion "beats the baseline on top-1" (higher rate and p < 0.05): **met**.
