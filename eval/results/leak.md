# Leak-trace benchmark (test sample, post-hoc, synthetic leaks)

50 source files (seed 20261205), each leaked at three levels:
- **A:** new hash, names removed.
- **B:** A plus a perturbed title.
- **C:** B without organization and time.

"Source" means the source file or an identical copy of it.

| Level | Source in top 1 | Source in top 5 | Title-only baseline, top 5 | McNemar p (top 5) | Author in top 3 suspects |
|---|---|---|---|---|---|
| A | 49/50 = 98.0% [89.5%, 99.6%] | 50/50 = 100.0% [92.9%, 100.0%] | 49/50 = 98.0% [89.5%, 99.6%] | 1.0000 | 34/34 = 100.0% [89.8%, 100.0%] |
| B | 48/50 = 96.0% [86.5%, 98.9%] | 50/50 = 100.0% [92.9%, 100.0%] | 43/50 = 86.0% [73.8%, 93.0%] | 0.0156 | 34/34 = 100.0% [89.8%, 100.0%] |
| C | 39/50 = 78.0% [64.8%, 87.2%] | 41/50 = 82.0% [69.2%, 90.2%] | 43/50 = 86.0% [73.8%, 93.0%] | 0.6250 | 27/34 = 79.4% [63.2%, 89.7%] |

The author column counts only sources with a non-generic author identity.
