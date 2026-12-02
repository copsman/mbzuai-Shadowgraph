# Grounding of the new AI text (post-hoc, confirmation sample)

Model: `gpt-5.4-mini-2026-03-17`. The rate counts **raw model outputs** that pass `groundingCheck` before any fallback.
In the app, an ungrounded text is replaced by the template.

| Text | Model outputs | Grounded | Rate [95% CI] |
|---|---|---|---|
| Graph explanations (30 views, seed 20261207) | 30 | 27 | 90.0% [74.4%, 96.5%] |
| Case summaries (25 level-A leak traces, seed 20261204) | 25 | 23 | 92.0% [75.0%, 97.8%] |

Group names proposed by the model and accepted by `groupNameGrounded`: 15/15
(100.0%); the others fall back to template names.

## Ungrounded outputs

- file 1836: unsupported `16,22`
- file 5440: unsupported `2`
- file 7686: unsupported `2`
- file 3109: unsupported `same organization ‘USGS’`, `same software ‘microsoft word 9’`, `author of ‘Visual Identity Paragraph Style Template (Draft)’ (source score 0.90)`
- file 18485: unsupported `author of ‘Lead in Pharmaceutical Products Background and Introduction’`
