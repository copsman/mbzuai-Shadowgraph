# AI decisions (labels: provisional-ai-consensus / provisional-ai-consensus)

## Identity resolution (n=99, 7 same)

| Model | Accuracy (95% CI) | Precision | Recall | F1 | ECE |
|---|---|---|---|---|---|
| jev | 76.8% (67.5%–84.0%) | 0.23 | 1.00 | 0.38 | 0.363 |
| jev-v2 | 92.9% (86.1%–96.5%) | 0.50 | 1.00 | 0.67 | 0.132 |
| gpt | 92.9% (86.1%–96.5%) | 0.50 | 1.00 | 0.67 | 0.226 |
| gpt-large | 98.0% (92.9%–99.4%) | 0.78 | 1.00 | 0.88 | 0.086 |
| baseline | 91.9% (84.9%–95.8%) | 0.45 | 0.71 | 0.56 | 0.081 |

McNemar: Jev v1 vs baseline p=0.0041; Jev v1 vs GPT p=0.0009; Jev v2 vs baseline p=1.0000; Jev v2 vs v1 p=0.0009.

## Categorization (n=185)

| Model | Accuracy (95% CI) | Macro-F1 | ECE |
|---|---|---|---|
| jev | 71.4% (64.5%–77.4%) | 0.61 | 0.138 |
| gpt | 71.4% (64.5%–77.4%) | 0.60 | 0.147 |
| gpt-large | 72.4% (65.6%–78.4%) | 0.62 | 0.045 |
| baseline | 73.5% (66.7%–79.3%) | 0.59 | 0.265 |

McNemar Jev vs baseline p=0.6516; Jev vs GPT p=1.0000.
