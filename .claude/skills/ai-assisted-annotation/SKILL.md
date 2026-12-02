---
name: ai-assisted-annotation
description: Create evaluation labels with AI pre-annotation and human verification, with full disclosure — two independent AI annotators, agreement (Cohen's kappa), verification sheets, import of the author's verified labels. Use whenever a benchmark needs gold labels (links, identity pairs, categories, explanations, new features).
---

# AI-assisted annotation (disclosed)

**Protocol agreed with the author.** AI labels are never presented as human labels.

1. **Guide first:** extend `docs/labeling-guide.md` with the label set, the definitions and borderline examples
   *before* labelling.
2. **Two independent annotators:**
   - Run two separate subagents (no shared context), given only the guide and the items. They are a different
     model family from the systems being evaluated.
   - Outputs go to `eval/data/annotations/annotator_A/<sample>.json` and `annotator_B/<sample>.json`.
   - Record the model and date in the file header or a README.
3. **Agreement:** `python3 eval/scripts/agreement.py` writes Cohen's κ to
   `eval/results/annotation_agreement.json`.
4. **Verification sheets:**
   - `python3 eval/scripts/build_labeling_sheets.py` writes `eval/labeling/<sample>.xlsx`.
   - Disagreements come first with an empty `final_label` that the person must fill. Agreements are
     pre-filled for the person to confirm or change.
5. **Human verification:** the person saves the completed sheets to `eval/data/verified/`. This is a `[human]`
   issue on the board; agents cannot do it.
6. **Import:** `python3 eval/scripts/import_verified.py` writes `eval/data/gold/*.json` and the correction
   rate. The evaluation scripts prefer gold when it exists.
7. **Report:**
   - The label source of every number (provisional AI consensus vs author-verified).
   - κ and the author's correction rate.
   - Disclosure in the README and the report.

## Never

- Write labels yourself and call them human or "author" labels.
- Let an annotator see the system's output when that would bias the label (blind the A/B sides, e.g.
  `explanations_blind.json`).
- Tune a system on the labelled test sample.
