# AI pre-annotations (disclosed; not human labels)

Every file here was written by an AI annotator, never by a person. Each sample has two annotators, A and B,
labelling independently from `docs/labeling-guide.md` and the sample alone. Neither sees the other's labels or any
system's output. Gold labels are the items both agree on, unless a person's check exists
(`eval/scripts/gold.ts`). Agreement: `eval/results/annotation_agreement.json` (`python3 eval/scripts/agreement.py`).

| Sample | Annotators | Date |
|---|---|---|
| `name_pairs`, `files`, `links`, `name_pairs_dev`, `explanations` | two Claude agents (Anthropic; a different model family from Jev and GPT) | 1–2 Dec 2026 |
| `name_pairs_confirm` (post-hoc check of identity v2) | two Claude agents in separate contexts, each given only the guide and the sample; their transcripts show that neither opened any other file | 4 Dec 2026 |

On `name_pairs_confirm`, the two annotators agree on all 100 pairs (κ = 1.0). Both are instances of the same model
family following the same guide, so their agreement shows consistent judgments. It is not independent proof that
the labels are right.
