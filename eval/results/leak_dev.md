# Leak-trace benchmark (development sample, post-hoc, synthetic leaks)

25 source files (seed 20261204), each leaked at three levels:
- **A:** new hash, names removed.
- **B:** A plus a perturbed title.
- **C:** B without organization and time.

"Source" means the source file or an identical copy of it.

| Level | Source in top 1 | Source in top 5 | Title-only baseline, top 5 | McNemar p (top 5) | Author in top 3 suspects |
|---|---|---|---|---|---|
| A | 25/25 = 100.0% [86.7%, 100.0%] | 25/25 = 100.0% [86.7%, 100.0%] | 25/25 = 100.0% [86.7%, 100.0%] | 1.0000 | 15/15 = 100.0% [79.6%, 100.0%] |
| B | 24/25 = 96.0% [80.5%, 99.3%] | 24/25 = 96.0% [80.5%, 99.3%] | 20/25 = 80.0% [60.9%, 91.1%] | 0.1250 | 15/15 = 100.0% [79.6%, 100.0%] |
| C | 17/25 = 68.0% [48.4%, 82.8%] | 18/25 = 72.0% [52.4%, 85.7%] | 19/25 = 76.0% [56.6%, 88.5%] | 1.0000 | 11/15 = 73.3% [48.0%, 89.1%] |

The author column counts only sources with a non-generic author identity.
