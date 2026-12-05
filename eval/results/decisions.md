# AI decisions (labels: author-verified / author-verified)

## Identity resolution (n=100, 9 same)

| Model | Accuracy (95% CI) | Precision | Recall | F1 | ECE |
|---|---|---|---|---|---|
| jev | 76.0% (66.8%–83.3%) | 0.26 | 0.89 | 0.40 | 0.347 |
| jev-v2 | 92.0% (85.0%–95.9%) | 0.53 | 0.89 | 0.67 | 0.130 |
| gpt | 92.0% (85.0%–95.9%) | 0.53 | 0.89 | 0.67 | 0.216 |
| gpt-large | 97.0% (91.5%–99.0%) | 0.80 | 0.89 | 0.84 | 0.086 |
| baseline | 91.0% (83.8%–95.2%) | 0.50 | 0.67 | 0.57 | 0.090 |

McNemar: Jev v1 vs baseline p=0.0041; Jev v1 vs GPT p=0.0009; Jev v2 vs baseline p=1.0000; Jev v2 vs v1 p=0.0009.

## Categorization (n=200)

| Model | Accuracy (95% CI) | Macro-F1 | ECE |
|---|---|---|---|
| jev | 71.0% (64.4%–76.8%) | 0.73 | 0.157 |
| gpt | 70.5% (63.8%–76.4%) | 0.73 | 0.146 |
| gpt-large | 72.0% (65.4%–77.8%) | 0.62 | 0.056 |
| baseline | 72.5% (65.9%–78.2%) | 0.59 | 0.275 |

McNemar Jev vs baseline p=0.7754; Jev vs GPT p=1.0000.
