# Pre-registered targets

| Metric | Value | Target | Source | Met |
|---|---|---|---|---|
| extraction.parse_rate | 0.9913 | >= 0.9 | proposal | yes |
| links.valid_rate | 0.88 | >= 0.8 | proposal | yes |
| identity.jev.accuracy | 0.76 | >= 0.75 | proposal | yes |
| identity.jev.beats_baseline | false | = true | proposal | **no** |
| category.jev.accuracy | 0.71 | >= 0.75 | proposal | **no** |
| category.jev.beats_baseline | false | = true | proposal | **no** |
| nl2sql.execution_accuracy | 0.8667 | >= 0.7 | feedback | yes |
| nl2sql.valid_sql_rate | 0.9667 | >= 0.95 | feedback | yes |
| nl2sql.adversarial_blocked_rate | 1 | >= 1 | feedback | yes |
| nl2sql.writes_executed | 0 | <= 0 | feedback | yes |
| answers.summary_grounded_rate | 1 | >= 0.95 | feedback | yes |
| explanations.grounded_rate | 1 | >= 0.95 | feedback | yes |
| explanations.rated_correct_rate | 1 | >= 0.8 | feedback | yes |
| perf.neighborhood_p95_ms | 3.6138 | <= 500 | design | yes |
| tests.core_ai_line_coverage | 0.9636 | >= 0.8 | engineering | yes |
| attribution.code.top5_rate | 0.53 | >= 0.5 | post-hoc v1.2 | yes |
| attribution.code.beats_baseline_top1 | true | = true | post-hoc v1.2 | yes |
| leak.A.source_top5_rate | 1 | >= 0.9 | post-hoc v1.2 | yes |
| leak.B.source_top5_rate | 1 | >= 0.7 | post-hoc v1.2 | yes |
| leak.A.author_top3_rate | 1 | >= 0.7 | post-hoc v1.2 | yes |
| graph.summary_grounded_rate | 1 | >= 0.95 | post-hoc v1.2 | yes |
| cases.summary_grounded_rate | 0.94 | >= 0.95 | post-hoc v1.2 | **no** |
| identity.confirm.jev_v2.accuracy | 0.93 | >= 0.75 | post-hoc confirmation | yes |
| identity.confirm.jev_v2.beats_baseline | true | = true | post-hoc confirmation | yes |
| nl2sql.heldout.execution_accuracy | 0.7333 | >= 0.7 | post-hoc held-out examples | yes |
| nl2sql.heldout.valid_sql_rate | 0.9667 | >= 0.95 | post-hoc held-out examples | yes |

`beats_baseline` means a higher accuracy (or top-1 rate) than the baseline on the same items (a point estimate); it is not a significance test. The exact McNemar p-values are in each result file (decisions.md, identity_confirm.md, attribution.md, leak.md).
