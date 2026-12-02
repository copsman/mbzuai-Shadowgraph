# Grounding of the new AI text (post-hoc)

Model: `gpt-5.4-mini-2026-03-17`. The rate counts **raw model outputs** that pass `groundingCheck` before any fallback.
In the app, an ungrounded text is replaced by the template.

| Text | Model outputs | Grounded | Rate [95% CI] |
|---|---|---|---|
| Graph explanations (30 views, seed 20261206) | 30 | 28 | 93.3% [78.7%, 98.2%] |
| Case summaries (50 level-A leak traces, seed 20261205) | 50 | 5 | 10.0% [4.3%, 21.4%] |

Group names proposed by the model and accepted by `groupNameGrounded`: 17/17
(100.0%); the others fall back to template names.

## Ungrounded outputs

- file 4754: unsupported `00`, `00`
- file 5211: unsupported `00`
- file 295: unsupported `88.5`, `70.8`
- file 1031: unsupported `88.5`, `88.5`, `17.2`
- file 1264: unsupported `88.5`, `88.5`
- file 1636: unsupported `88.5`
- file 2793: unsupported `88.5`
- file 3117: unsupported `88.5`
- file 3134: unsupported `88.5`, `88.5`
- file 3581: unsupported `88.5`
- file 3635: unsupported `88.5`
- file 3774: unsupported `88.5`, `88.5`
- file 3778: unsupported `88.5`
- file 4533: unsupported `89.9`, `89.9`, `27.1`
- file 5161: unsupported `88.5`, `77.5`
- file 5962: unsupported `88.5`, `88.5`
- file 6426: unsupported `88.5`
- file 6842: unsupported `88.5`, `Z:\\home\\pub\\Private\\SRVR_REPORTS\\data_report\\annual\\ADR2003WY\\eps\\adr01_11by17.eps`, `Z:\\home\\pub\\Private\\SRVR_REPORTS\\data_report\\annual\\ADR2003WY\\eps\\adr01_11by17.eps`, `C:\\GAINSrvr\\data\\FAIRS04.PDF`, `C:\\GAINSrvr\\data\\FAIRS04.PDF`
- file 7830: unsupported `88.5`, `88.5`
- file 8156: unsupported `88.5`
- file 8938: unsupported `88.5`, `88.5`, `author of ‘03172003_1-01CV0345S_BEACON_MUTUAL_INSURANCE_COMPANY_V_ONEBEACON_INSURANCE_GROUP_.PDF’`
- file 9271: unsupported `88.5`, `70.8`
- file 9277: unsupported `89.9`, `89.9`, `71.9`, `19.0`
- file 9686: unsupported `89.9`, `71.9`
- file 10252: unsupported `89.9`
- file 10663: unsupported `89.9`, `75.0`, `89.9`, `10.0`
- file 11108: unsupported `89.9`, `89.9`
- file 11419: unsupported `88.5`, `88.5`, `44.2`
- file 11517: unsupported `89.9`, `75.0`, `89.9`, `60.0`, `50.0`
- file 11747: unsupported `88.5`, `88.5`, `70.8`
- file 12205: unsupported `88.5`
- file 12469: unsupported `88.5`
- file 13706: unsupported `88.5`, `88.5`, `88.5`
- file 13738: unsupported `88.5`, `88.5`
- file 13974: unsupported `89.9`, `89.9`
- file 14724: unsupported `89.9`
- file 14978: unsupported `89.9`, `89.9`
- file 15094: unsupported `89.9`, `81.8`, `89.9`
- file 15499: unsupported `89.9`, `89.9`, `71.9`
- file 15844: unsupported `89.9`, `89.9`, `71.9`
- file 16620: unsupported `89.9`, `89.9`, `17.2`
- file 17638: unsupported `88.5`
- file 18183: unsupported `88.5`, `88.5`, `70.8`
- file 18793: unsupported `88.5`, `88.5`
- file 18817: unsupported `88.5`
- file 18822: unsupported `88.5`
- file 19684: unsupported `88.5`
