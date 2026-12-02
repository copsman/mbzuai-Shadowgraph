# Grounding of the new AI text (post-hoc)

Model: `gpt-5.4-mini-2026-03-17`. The rate counts **raw model outputs** that pass `groundingCheck` before any fallback.
In the app, an ungrounded text is replaced by the template.

| Text | Model outputs | Grounded | Rate [95% CI] |
|---|---|---|---|
| Graph explanations (30 views, seed 20261206) | 30 | 30 | 100.0% [88.6%, 100.0%] |
| Case summaries (50 level-A leak traces, seed 20261205) | 50 | 47 | 94.0% [83.8%, 97.9%] |

Group names proposed by the model and accepted by `groupNameGrounded`: 17/17
(100.0%); the others fall back to template names.

## Ungrounded outputs

- file 6842: unsupported `Z:\\home\\pub\\Private\\SRVR_REPORTS\\data_report\\annual\\ADR2003WY\\eps\\adr01_11by17.eps`, `Z:\\home\\pub\\Private\\SRVR_REPORTS\\data_report\\annual\\ADR2003WY\\eps\\adr01_11by17.eps`, `C:\\GAINSrvr\\data\\FAIRS04.PDF`, `C:\\GAINSrvr\\data\\FAIRS04.PDF`
- file 8938: unsupported `author of ‘03172003_1-01CV0345S_BEACON_MUTUAL_INSURANCE_COMPANY_V_ONEBEACON_INSURANCE_GROUP_.PDF’`
- file 13974: unsupported `title ‘Updated Program’ matches (100% of words)`, `author of ‘Updated Program’`
