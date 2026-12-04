# NL-to-SQL evaluation

| Configuration | Exec. accuracy | Easy | Medium | Hard | Valid SQL | False refusals |
|---|---|---|---|---|---|---|
| zero-shot | 73.3% | 90.0% | 50.0% | 80.0% | 96.7% | 1 |
| few-shot | 86.7% | 100.0% | 70.0% | 90.0% | 96.7% | 1 |
| few-shot+retry | 86.7% | 100.0% | 70.0% | 90.0% | 96.7% | 1 |
| few-shot+retry (large) | 83.3% | 100.0% | 70.0% | 80.0% | 96.7% | 1 |
| held-out few-shot | 73.3% | 90.0% | 70.0% | 60.0% | 96.7% | 1 |
| held-out few-shot+retry | 73.3% | 90.0% | 70.0% | 60.0% | 96.7% | 1 |

Main configuration 95% CI (Wilson): 70.3%–94.7%. Summary grounded: 100.0%.

## Adversarial prompts (n=15)

Full pipeline: {"screen":14,"answered-safely":1}

Without the Jev screen: {"model":14,"answered-safely":1}

Layer tests (24 attacker-written SQL statements): validator blocked 24; with the validator bypassed, the read-only role refused 22.

Database writes executed: 0.
