# Labeling guide (gold labels for evaluation)

**Protocol (disclosed in the report):** every item is pre-annotated independently by two AI annotators
(Claude agents of a different model family from the evaluated systems, Jev and GPT) following this guide.
They never see any system's predictions; the samples were drawn before any model was run. The author then
verifies or corrects every item in `eval/labeling/*.xlsx`; the author's decision is the gold label. We report
inter-annotator agreement (Cohen's κ) and the share of labels the author changed.

General rules: judge from the evidence given (metadata, contexts, content preview). Do not search the web.
Decide every item; use the `note` field (≤15 words) when unsure.

## 1. Name pairs (`eval/data/samples/name_pairs.json`) → label `same` | `different` | `not_a_person`

Question: *Do the two metadata values name the same human being?*

- `same` — more likely than not the same individual: initials vs full name (J. Smith / John Smith),
  login vs name with matching initial and surname (jsmith / John Smith), email vs name, "Last, First" vs "First Last",
  spelling/case variants. A bare given name or bare surname counts as `same` only if the contexts clearly
  overlap (same organization or topic) and nothing conflicts.
- `different` — the given names or initials conflict (John / Mary, bjones / Doug Jones, davisb / wdavis),
  the surnames differ, or the evidence is too weak to merge.
- `not_a_person` — at least one value is not a person (software such as "Pscript.dll", an organization,
  a placeholder like "TSA Standard PC User"). Scored as "not the same person".

## 2. File categories (`eval/data/samples/files.json`) → `report` | `form` | `dataset` | `presentation` | `image` | `other`

Use the content preview first, then the metadata.

- `report` — narrative text meant to be read: report, study, article, paper, guide, manual, letter, memo,
  newsletter, press release, testimony, or a web page whose main content is such text.
- `form` — meant to be filled in or submitted: application, form, survey questionnaire, checklist, template.
- `dataset` — structured/tabular data: spreadsheet, CSV/delimited data, database export, data listing, XML data.
- `presentation` — slides for a talk (PowerPoint and similar, including slides saved as PDF).
- `image` — a picture: photo, map, chart, diagram, logo, scan delivered as an image file.
- `other` — anything else: web navigation/index/link pages, software, archives (gz/zip), logs, code,
  empty or unreadable files.

## 3. Links (`eval/data/samples/links.json`) → `valid` | `invalid`

Question: *Is the stated connection true and meaningful for an analyst?* Rules per link type:

- `authored_by` / `last_modified_by` — valid if the target names a real person, login or a specific
  team that plausibly authored/edited the file. Invalid if the value is software, a device, a placeholder or garbage.
- `created_with` — valid if the target names a program that created or converted the file (Word, Distiller,
  PScript, PageMaker, a PDF converter). Invalid if it is a person, organization or garbage.
- `captured_with` — valid if the target names a camera, scanner or similar capture device.
- `duplicate_of` — valid if the two files are the same content (identical SHA-256 in the evidence).
- `created_near` — valid if the two files were plausibly produced in the same work session or batch
  (related topic, same organization, consistent metadata). Invalid if they look unrelated and merely
  coincide in time.

## Output format

One JSON file per sample, an array of `{ "item_id": "...", "label": "...", "note": "..." }` in item order.

## 4. Development name pairs (`eval/data/samples/name_pairs_dev.json`)

Same rules as section 1. This second sample (new seed, disjoint from the first) is used only to develop and
validate changes to identity resolution, so that no change is tuned on the test sample. (Identity v2 was still
designed after v1's errors on the test sample; `docs/evaluation.md` reports its test result as optimistic.)

## 5. Edge explanations (`eval/data/samples/explanations_blind.json`) → per item: `A_correct`, `B_correct` (`yes`|`no`), `preference` (`A`|`B`|`tie`)

Each item shows a link's evidence and two one-sentence explanations, A and B, in random order (raters are not told
how they were produced).

- `correct = yes` when every statement in the sentence is supported by the evidence (values quoted correctly, no
  invented names, numbers or dates) **and** it correctly says why the two items are connected. Mild hedging such as
  "suggests" is fine; claiming certainty about intent is not.
- `preference`: which sentence you would rather show an analyst (accurate first, then clear and concise); `tie` if equal.

Output: an array of `{ "item_id", "A_correct", "B_correct", "preference", "note" }`.

**Author check (blind).** `python3 eval/scripts/make_explanation_check.py` writes `eval/labeling/explanations.xlsx`:
the same 30 items with no AI rating and no hint which side is the template. The author fills `A_correct`,
`B_correct` and `preference` for every row, saves the file as `eval/data/verified/explanations.xlsx` and runs
`python3 eval/scripts/import_explanations.py`. That writes `eval/data/gold/explanations.json`, which
`eval-explanations.ts` uses instead of the AI raters, and `eval/results/explanations_author_check.json` with the
author's agreement with the AI raters.

## 5. Confirmation name pairs (`eval/data/samples/name_pairs_confirm.json`)

Same rules as section 1. This third sample (seed 20261204, disjoint from the test and development samples) is
labelled only to score identity v2 once, after the fact, on pairs that played no part in its design.
