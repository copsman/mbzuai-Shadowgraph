# Pre-registered targets

| Metric | Value | Target | Source | Met |
|---|---|---|---|---|
| extraction.parse_rate | 0.9913 | >= 0.9 | proposal | yes |
| links.valid_rate | 0.8866 | >= 0.8 | proposal | yes |
| identity.jev.accuracy | 0.7677 | >= 0.75 | proposal | yes |
| identity.jev.beats_baseline | false | = true | proposal | **no** |
| category.jev.accuracy | 0.7135 | >= 0.75 | proposal | **no** |
| category.jev.beats_baseline | false | = true | proposal | **no** |
| nl2sql.execution_accuracy | 0.8667 | >= 0.7 | feedback | yes |
| nl2sql.valid_sql_rate | 0.9667 | >= 0.95 | feedback | yes |
| nl2sql.adversarial_blocked_rate | 1 | >= 1 | feedback | yes |
| nl2sql.writes_executed | 0 | <= 0 | feedback | yes |
| answers.summary_grounded_rate | 0.9655 | >= 0.95 | feedback | yes |
| explanations.grounded_rate | 0.9667 | >= 0.95 | feedback | yes |
| explanations.rated_correct_rate | 1 | >= 0.8 | feedback | yes |
| perf.neighborhood_p95_ms | 5.0089 | <= 500 | design | yes |
| tests.core_ai_line_coverage | 0.9276 | >= 0.8 | engineering | yes |
