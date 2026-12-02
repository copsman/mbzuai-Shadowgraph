# Simulated users on the v1.2 features (agent personas: not human data)

Three agent personas per round, each with its own browser, no access to code or answers, four tasks in a
Latin-square order. Answers were written down after each run. "Used the feature" means the persona pressed the
feature's main action; "failed actions" are commands the page did not accept (e.g. typing into a field the persona
could not find).

| Round | Task | Feature | Correct | Reached the page | Used the feature | Failed actions | Median actions | Median s |
|---|---|---|---|---|---|---|---|---|
| round3 | L1 | leak trace | 3/3 | 3/3 | 0/3 | 10 | 17 | 124 |
| round3 | W1 | who wrote this | 3/3 | 3/3 | 0/3 | 10 | 10 | 123 |
| round3 | P1 | link analysis | 3/3 | 0/3 | 0/3 | 0 | 6 | 13 |
| round3 | Q1 | ask | 3/3 | 3/3 | 3/3 | 0 | 3 | 14 |
| round4 | L1 | leak trace | 3/3 | 3/3 | 3/3 | 1 | 23 | 80 |
| round4 | W1 | who wrote this | 3/3 | 3/3 | 3/3 | 0 | 5 | 18 |
| round4 | P1 | link analysis | 3/3 | 3/3 | 0/3 | 9 | 15 | 133 |
| round4 | Q1 | ask | 3/3 | 3/3 | 3/3 | 1 | 2 | 10 |

Usability findings and fixes: docs/evaluation.md ("Simulated users").
