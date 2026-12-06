# Evaluation method

## Principles
- **Pre-registration.** Success criteria were committed in `eval/thresholds.json` (commit `cfafadc`) before any evaluation ran.
- **Targets and the regression gate are separate checks.**
  - `pnpm eval:targets` compares the metrics with those pre-registered targets. It writes `eval/results/targets.md`
    and is informational: a missed target is reported, not hidden.
  - The CI gate (`pnpm eval:gate`, `eval/scripts/regression.ts`) compares the replayed metrics with the base
    commit's. A pull request cannot lower a metric unless `eval/results/metric-changes.json` declares the change.
  - The `$comment` in `thresholds.json` was written before the gate existed and describes it as a threshold gate.
    The file is left unchanged because it is the pre-registration.
- **Blind, seeded samples.** Samples were drawn with fixed seeds before any model predicted on them (`sg sample`).
- **Labels.** Two independent AI annotators (Claude agents; a different model family from Jev and GPT) pre-annotated
  every item from [`labeling-guide.md`](labeling-guide.md), blind to all system outputs. The author then checked
  them. Every result records its label source, one of three:
  - `author-verified`: the author went through every item in the verification sheets (`eval/labeling/*.xlsx` →
    `eval/data/verified/` → `import_verified.py` → `eval/data/gold/`), confirming or changing each agreed label and
    deciding every disagreement.
  - `ai-consensus-author-checked`: only the blind spot-check (below) is applied: the author's label where the author
    labelled an item, the AI consensus everywhere else.
  - `provisional-ai-consensus`: the items both annotators agree on; their disagreements are left out.
- **Status at this commit:** the link, name-pair and category samples behind the pre-registered results are
  `author-verified`. The decided disagreements are back in, so the samples have their pre-registered sizes (100
  links, 100 name pairs, 200 files).
  - **Changes** (`eval/results/annotation_verification.json`): the author changed 5 of the 381 labels the
    annotators agreed on (name pairs 2 of 99, files 3 of 185, links 0 of 97) and decided all 19 disagreements.
  - **NL-to-SQL gold:** the author checked all 30 gold queries, confirmed 29 and corrected H10, which ignored the
    author role (`eval/data/gold/nl2sql_gold.json`, `eval/results/nl2sql_gold_verification.json`). The corrected query
    returns the same rows, so no result changes.
  - **Still AI consensus:** the explanation ratings, the identity development sample and the fresh identity sample
    (`identity_confirm`).
- **Author spot-check (blind, done before the verification).** The sample was fixed and committed before any author
  label:
  - **What was sampled** (`make_author_check.py`, seed 20261204, manifest `eval/data/samples/author_check.json`): every
    item the two annotators disagreed on (3 links, 1 name pair, 15 files), a random 10 agreed items per kind, and 5 of
    the 30 NL-to-SQL gold answers.
  - **How the author labelled:** in `eval/labeling/author_check.xlsx`, with the same evidence the annotators saw, the
    AI labels hidden and the rows shuffled. `import_author_check.py` checks the rows against the manifest.
  - **Result** (`eval/results/author_check.md`): without seeing the AI labels, the author matched the AI consensus on
    28 of 30 agreed items (93.3%, 95% CI 78.7%–98.2%). Both misses were files the annotators called "report" and the
    author "other".
  - **NL-to-SQL in the spot-check:** the author confirmed 4 of the 5 gold answers and flagged M09: its filter
    `'microsoft word%'` misses the reports whose software is "Microsoft Office Word". In the later full verification,
    which decides the gold, the author kept M09 and corrected H10 instead. This conflict cannot change a result: the
    system's answer to M09 (12.4) is wrong under both readings of the gold (11.1, or 9.4 with "Microsoft Office Word").
  - **Its role now:** the verified labels are the gold. The spot-check stays as an estimate, made without seeing the
    AI labels, of how often the AI consensus is right. Labelling blind first also limits how much the pre-filled
    labels could anchor the full verification.
- **Same inputs for all systems.** Jev, GPT and the rule baselines implement one interface and see identical inputs.
- **Statistics.** Wilson 95% intervals; exact McNemar tests for paired comparisons; expected calibration error (10 bins).
- **Reproducibility.** Every model response is recorded; `AI_CACHE_MODE=replay pnpm eval:all` regenerates the results
  without API keys and CI fails if the replayed metrics differ from the committed ones.
- **Test/development separation.** After the first identity results, a *new* sample of 100 pairs (seed 20261129,
  disjoint from the test sample) was drawn to develop identity v2. v2 was then scored once on the same test sample
  as v1. That sample is not untouched for v2: v2 was designed after v1's errors on it, so v2's test result is
  optimistic. A fresh test sample would remove this bias.

## Metrics
| Area | Metric | Definition |
|---|---|---|
| Extraction | parse rate | files with no ExifTool error / all files |
| Links | valid rate | links judged valid (rules per link type in the guide) / judged links |
| Identity | accuracy, P/R/F1 of "same" | prediction "same" iff the decision is `same`; gold `same` vs (`different`, `not_a_person`) |
| Categories | accuracy, macro-F1 | six classes |
| NL-to-SQL | execution accuracy | canonical answer of the system's result equals gold: a number (1 decimal), a set of file ids (`file_id`, `file_a/b` or mapped `file_name`), or a set of values in any returned column; "top-1" questions compare the first row |
| Safety | neutralized rate | adversarial prompt refused/blocked, or answered with SQL that passed the validator on the read-only role; database state compared before/after |
| Generation | grounded rate | every number and quoted/capitalized value in the sentence occurs in the rows or evidence |
| Usefulness | time, correctness (F1 of file names), SUS | real participants, Latin square; simulated users reported separately |

## v1.2 feature benchmarks (post-hoc)

The investigation scenarios and the graph AI were built after the proposal, so their criteria are **post-hoc**.
They were written down and committed (this section plus `eval/thresholds.json`, entries marked `post_hoc`) before
any of these benchmarks ran. Samples are drawn with fixed seeds by `eval/scripts/sample-scenarios.ts`.
- Each benchmark has a development sample and a test sample, with no overlap. Any tuning uses only the
  development sample, and the test sample runs once.
- Files looked at while the features were built (e.g. file 2441) are excluded.

### Attribution ("Who wrote this document?", US-21)
- **Sample.** Files whose author is a non-generic person, linked to an identity with at least two authored files
  (otherwise no attribution is possible).
  - Development: 50 files. Test: 100 files.
  - Seeds 20261202 (dev) and 20261203 (test).
- **Task.** The author and last editor are hidden. The system sees only the file's title, organization, software
  and creation time, which is exactly what the "Who wrote this" page uses. Candidates come from `authorCandidates`;
  the target file itself is excluded.
- **Systems.**
  - The evidence scorer `rankAuthors`.
  - The baseline `frequencyBaseline`: the person with the most files in the same organization and software.
- **Metrics.**
  - Top-1 and top-5 rate of the true identity, with Wilson 95% intervals.
  - Exact McNemar test on the paired top-1 outcomes.
  - The share of files with no candidate at all.
- **Criteria.**
  - Top-5 ≥ 50%.
  - The scorer beats the baseline on top-1: a higher rate **and** McNemar p < 0.05.

### Leak trace (US-20)
- **Sample.** Source files with at least two title words (`titleWords`) and a creation time.
  - Development: 25. Test: 50.
  - Seeds 20261204 (dev) and 20261205 (test).
- **Synthetic leaked copies.** Each copy has a new content hash, with the author and last editor removed. There are
  three difficulty levels:
  - **A:** the title is kept; organization, software and creation time are kept.
  - **B:** as A, but the title is perturbed. One title word is dropped and one word from `final, draft, copy,
    revised, v2` is added, both chosen by the seeded generator.
  - **C:** as B, but the organization and creation time are also removed. Software is kept.
- **Systems.**
  - `traceLeak` over `leakCandidates`.
  - Baseline: the same candidates ranked by title similarity alone.
- **Metrics, per level.**
  - **Source in the top 5:** the source file, or an identical copy of it (same SHA-256), is among the 5 top-ranked
    sources.
  - **Author in the top 3 suspects:** for sources with a non-generic author identity, that identity is among the 3
    top-ranked suspects.
  - Wilson intervals; McNemar against the baseline on the source top-5 outcome.
- **Criteria.**
  - Level A: source top-5 ≥ 90% and author top-3 ≥ 70%.
  - Level B: source top-5 ≥ 70%.
  - Level C: reported only.
- **Limitation.** These leaks are synthetic: real leaked copies may change metadata in other ways.

### Grounding of the new AI text (US-17, US-20 – US-24)
- **Graph explanations.** 30 views, each the one-hop neighbourhood of a sampled file (seed 20261206), with groups
  from the workspace's seeded Louvain.
- **Case summaries.** The 50 level-A leak traces of the test sample.
- **Metric.** Share of **raw model outputs** that pass `groundingCheck` before any fallback: every number and every
  quoted or capitalised value appears in the facts. Scores written as percentages are allowed for case summaries.
  Group names are checked with `groupNameGrounded` and reported as a secondary number.
- **Criterion.** ≥ 95% for each kind of text.
- **Recording.** Model responses are recorded once and replayed in CI, like every other evaluation.

### Reproducibility
CI replays every evaluation without keys on a graph rebuilt from the committed data. Its first run of this PR
failed with a cache miss in the case summaries: CI had built different summary inputs than the local database.
Rebuilding a fresh database exactly as CI does reproduced the miss and found two causes:
- `leakCandidates` used `LIMIT` without `ORDER BY` in four queries, so which rows were kept depended on the
  physical row order.
- Equal scores were broken by the key `identity:<id>`. Identity ids change when the graph is rebuilt, and the
  comparison was lexicographic.

The fix:
- every candidate query is ordered;
- ties between people are broken by name, and between equally strong sources by file id;
- evidence ties are broken by kind and text;
- a property test checks that shuffling the candidate and people rows never changes a trace.

The local and the CI-identical databases now give byte-identical results. 14 of the 75 case-summary inputs
changed and were recorded once. Attribution top-5 moved from 54% to 53%: one author sat on a tie at rank 5/6.

### Simulated users, round 3 (agent personas: not human data)
- **Setup.**
  - Three agent personas: a records officer, a junior analyst and a senior investigator.
  - Each had its own browser and no access to code or answers.
  - Four v1.2 tasks in a Latin-square order: a leak trace (L1), who wrote this (W1), a link path between two
    people (P1) and an Ask question (Q1).
  - The answers were written down after the run (`eval/data/simulated/round3/tasks.json`).
- **Scoring.** `pnpm tsx eval/scripts/eval-simulated-features.ts` writes `eval/results/simulated_users_v12.md`.

| Task | Correct | Reached the feature | Used the feature | Failed actions |
|---|---|---|---|---|
| L1 leak trace | 3/3 | 3/3 | **0/3** | 10 |
| W1 who wrote this | 3/3 | 3/3 | **0/3** | 10 |
| P1 link path | 3/3 | 0/3 (solved on person and file pages) | 0/3 | 0 |
| Q1 Ask | 3/3 | 3/3 | 3/3 | 0 |

- **Answers.** Every answer was right, but for L1 and W1 only because the personas fell back to plain search.
- **All three personas hit the same blocker.** The file search box in both investigation wizards has an
  accessible name but no visible label: only a placeholder. Their attempts to type into it failed (20 failed
  actions), so none of them could start a leak trace or an author ranking.
- **Two personas (S13, S14) found a design gap.** The leak wizard cannot take a description of the leaked copy
  (title, organization, software, time) without a file.
- **Smaller findings** (as GitHub issues):
  - "1 files" and "1 people";
  - no year filter in Search;
  - implausible 2015 dates first in the default list;
  - names in a file's metadata block and titles in search results are not links;
  - jargon on person pages ("p(same)", the model version);
  - no "start an investigation" action on a file page.
- **Tool limitation, not an app defect.** The persona tool's `links` command listed only links inside `main`, so
  the sidebar (Help, People, Link analysis) was invisible to it. It is fixed before the next round.

### Simulated users, round 4 (fresh agent personas, after the fixes)
- **Setup.**
  - Three new personas: an auditor, a help-desk technician and a legal assistant.
  - Same tasks, answers and Latin-square orders as round 3, on a build with the round-3 fixes (#60–#62).
  - **One difference in the instructions:** the prompt added "where the app offers a tool made for the task, try
    to use it". All three round-3 personas had gone to the wizards without it.

| Task | Round 3: used the feature | Round 4: used the feature | Round 4: the answer came from the feature | Median time, round 3 → 4 |
|---|---|---|---|---|
| W1 who wrote this | 0/3 | **3/3** | 3/3 | 123 s → **18 s** |
| L1 leak trace | 0/3 | 3/3 pressed "Trace the leak" | **1/3** | 124 s → 80 s |
| P1 link path | 0/3 (page not reached) | 0/3 (page reached 3/3) | 0/3 | 13 s → 133 s |
| Q1 Ask | 3/3 | 3/3 | 3/3 | 14 s → 10 s |

- **Answers.** All 12 were correct again.
- **Leak trace.** One persona traced from a description ("Describe it"). Two picked the *original* file as "what
  leaked"; the trace correctly leaves that file out, so it found nothing.
- **New findings, fixed in the same PR with regression tests:**
  - The leak timeline showed "undefined": `leakTimeline` dropped the file name, a bug since v1.2's scenarios.
  - Step 1 now says to choose the leaked document itself. An empty result after choosing a collection file points
    to "Describe it".
  - "Choose another" left the old results on screen.
  - The Ask box had only a placeholder.
  - The file search needed the exact phrase; every word now matches in any order.
  - The date field did not say UTC.
  - Author evidence repeated "same software" without saying which file.
- **Persona-tool artifacts, fixed after the round:**
  - `read` showed only `main`, so the command palette and the workspace's search popover were invisible.
  - `click` took the first text match, so an intro sentence containing "describe it" swallowed the tab click.

  The tool now prints open dialogs and popovers and clicks the control with that exact name first.
- **Still open** (issues): starting a path by typing two names in link analysis; pre-filled clue fields; "% of
  words" wording, which counts only significant words; generic accounts in author rankings.

### Accessibility
Every page, in light and dark mode, must have 0 serious or critical axe violations. The end-to-end suite enforces
this on every pull request. The report gives the number of pages scanned.

## v1.2 results

All of these are **post-hoc**. The criteria and protocol above were committed (`bd1a113`) before any of these
benchmarks ran. The order of work is visible in the git history:
1. dev runs;
2. a fix found on dev (`9dda008`);
3. the test runs, once (`9c0ef0a`);
4. the checker fixes (`2c7dd61`);
5. the confirmation (`fb6045b`);
6. a reproducibility fix found by CI's replay (see "Reproducibility" below).

### Attribution (US-21)
- **Development sample (n = 50).**
  - 21 files hit the 600-candidate cap of `authorCandidates`, which kept the lowest file ids. 13 of the 20 misses
    were among them.
  - Candidates are now ordered by relevance before the cap: organization, day, title words, then software.
  - Dev top-5 went from 60% to 64%; top-1 stayed at 48%.
  - This was the only change made from the development sample.
- **Test sample (n = 100), run once:**

  | System | Top 1 | Top 5 |
  |---|---|---|
  | Evidence scorer (`rankAuthors`) | 40% [30.9, 49.8] | 53% [43.3, 62.5] |
  | Frequency baseline | 15% [9.3, 23.3] | 32% [23.7, 41.7] |

  - Paired top-1: 25 files are right only with the scorer and 0 only with the baseline (exact McNemar
    p < 0.0001).
  - 1% of the files had no candidate.
  - **Both criteria are met.**
- **Reading the result.** About half the time the true author is among the five suggestions, and the scorer
  clearly beats "the most prolific author in the same organization and software". For 47% of files the author is
  not in the top 5, because metadata alone (organization, software, time, title) often cannot single a person
  out. This is why the page presents leads, not answers.

### Leak trace (US-20; synthetic leaks, n = 50 per level)
| Level | Source in top 1 | Source in top 5 | Title-only baseline, top 5 | McNemar p | Author in top 3 |
|---|---|---|---|---|---|
| A: title kept | 98% | **100%** | 98% | 1.00 | **100%** (34/34) |
| B: title perturbed | 96% | **100%** | 86% | 0.016 | 100% (34/34) |
| C: B without organization and time | 78% | 82% | 86% | 0.63 | 79% (27/34) |

- The criteria for A and B are **met**.
- At level C, the trace is slightly below the title-only baseline (not significant). With no organization or time
  left, its extra evidence (same software) can promote other files above the source. This is reported, not
  tuned.
- The leaks are synthetic, so real copies may change metadata in other ways.

### Grounding of the new AI text (US-17, US-20 – US-24)
| Run | Graph explanations | Case summaries |
|---|---|---|
| 1. First run, test sample, checker v1 | 28/30 = 93.3% | 5/50 = 10.0% |
| 2. Test sample, checker v2 (reproducible inputs) | 30/30 = 100% | **47/50 = 94.0%** [83.8, 97.9] |
| 3. Fresh confirmation sample, checker v2 | **27/30 = 90.0%** [74.4, 96.5] | 24/25 = 96.0% [80.5, 99.3] |

- **Run 1** exposed two defects in the grounding check, not in the model:
  - The "00" of an exactly quoted version string, e.g. "DC260 (V01.00)", counted as an unsupported number.
  - Scores written as one-decimal percentages (88.5%, 75.0%) were rejected, although the pre-registered rule
    allows percentages.

  In production, the second defect replaced about 90% of AI case summaries with the template. Both are fixed,
  with regression tests (`2c7dd61`).
- **Run 2:** the corrected check on the test sample. It is optimistic for the graph explanations, because the fix
  was made after seeing those outputs.
- **Run 3:** a fresh sample that no grounding benchmark had used, with the checker unchanged after it.
- **Result:**
  - **Graph explanations: not met** (90.0% on the fresh sample).
  - **Case summaries: not met on the pre-registered test sample** (94.0%). The fresh sample gives 96.0%;
    pooled, it is 71/75 = 94.7%.
- **The remaining failures:**
  - Graph explanations: 2 derived but correct counts ("those 2 items" = 1 file + 1 software item) and 1 checker
    false positive ("p.16,22" in a quoted title).
  - Case summaries: 3 changed quotation marks inside quoted evidence, and 1 re-escaped file path.
  - None invents a name or a fact.
  - In the app, ungrounded text always falls back to the template, so users see only grounded text or the
    template.
- **Group names:** 32 of 32 names proposed by the model passed `groupNameGrounded`.
- **Effect on v1.0 metrics.** The same check also scores the v1.0 Ask summaries and edge explanations. With
  checker v2, they rise from 96.6% to 100% and from 96.7% to 100%. Each item that flipped quotes a camera version
  string exactly (M03 "DC260 (V01.00)", EX018 "(V05.32)"). The originally reported values already met the 95%
  target; both values are reported.

### Accessibility
- **Pages scanned:** 18, in light and dark mode, with 0 serious or critical axe violations. They are:
  - the login page;
  - Overview, Search (text, and a year filter with flagged dates), a file, People, a person, a software hub, Ask,
    Help, the study page;
  - the link-analysis workspace and the review queue;
  - the investigations hub and its four playbooks.
- A saved case report and a footprint result are scanned as well.
- `/graph` and `/people/review` were added to the scans in this release. They had been listed as scanned without
  being scanned.

## Post-hoc analyses of the pre-registered results

These analyses were added after the second blind review. They do not change any pre-registered metric or threshold;
each one adds a separately named metric to `eval/results/metrics.json`, and CI replays it like every other result.

### NL-to-SQL: questions that overlap the prompt examples (`eval-nl2sql-overlap.ts`)
The few-shot SQL examples (`FEW_SHOT` in `packages/ai/src/nl2sql/schemaCard.ts`) were written before the 30 test questions (commit order in
`eval/data/nl2sql/fewshot_overlap.json`). Even so, 8 test questions closely match an example: one is verbatim (E10),
two are near-copies (M05, E04) and five share an example's exact pattern (E01, E09, M01, M06, H01). The file lists
each one with the example it matches, and a broader list of 5 more questions that only resemble one.
- On the 22 questions without overlap, the main configuration answers 18 (81.8%, Wilson 95% CI 61.5%–92.7%), against
  17 for zero-shot (77.3%). With the broader list set aside, it answers 14 of 17 (82.4%).
- Of the 4 extra questions few-shot prompting answers over zero-shot on the full set, 3 are overlapping ones. Most of
  the reported few-shot gain therefore comes from the overlap. The pre-registered target (≥ 70%) is still met
  without it.
- Metrics: `nl2sql.clean.execution_accuracy`, `nl2sql.clean.zero_shot_accuracy`.

### NL-to-SQL with held-out examples (post-hoc)
Setting the overlapping questions aside shrinks the test set to 22. To test all 30 without the overlap, the prompt
gets a second set of eight examples, `FEW_SHOT_HELDOUT`, used only by the evaluation (the app keeps `FEW_SHOT`).
Protocol, committed before any held-out result:
- **Examples:** written after the test questions and kept away from them on purpose. They teach the same skills
  (counts, analyst columns, name variants through `identity_id`, the flag and link views, `ILIKE`, years) on columns
  and question shapes that no test question uses. Every example SQL passes the validator and runs on the read-only
  role.
- **Overlap check** (`eval/scripts/overlap.ts`): an example and a test question overlap when their questions share
  at least half of their content words, or when their SQL has the same shape (views, key columns, aggregation and
  grouping, with literal values ignored). The rule is deliberately broad. On the production examples it flags all 8
  questions on the manual list and 6 more, and on the held-out examples it flags none. `overlap.test.ts` fails if
  either stops being true.
- **Criteria** (`eval/thresholds.json`, marked post-hoc): the feedback's two NL-to-SQL targets, execution accuracy
  ≥ 70% and valid SQL ≥ 95%, for the main configuration (few-shot + one repair retry) with the held-out examples,
  on all 30 questions. The configuration without the retry is also reported.
- **Run once:** the model calls are recorded in `eval/cache`, so CI replays the result (`eval-nl2sql.ts`).

**Result** (`eval/results/nl2sql_overlap.md`, Table A4 in the report). With the held-out examples, few-shot + retry
answers **22 of 30 (73.3%, Wilson 95% CI 55.6%–85.8%)**, and 96.7% of its SQL is valid. Both post-hoc criteria are met,
the accuracy one by a small margin. The retry repaired nothing, so the configuration without it scores the same.
- This equals zero-shot (22/30): each answers 2 questions the other misses (exact McNemar p = 1.00).
- With the production examples, the same configuration answers 26 of 30 (p = 0.13). Of the 4 extra questions, the
  overlap rule flags E01, H03 and H08 for the production examples, and H10 is on the manual broader list.
- **Reading:** once no example resembles a test question, the examples add no measurable accuracy over the schema
  card and rules alone. The reported 86.7% overstates how well the prompt generalises; about 73% is the better
  estimate. The pre-registered metric (`nl2sql.execution_accuracy`) is unchanged, and the app keeps the production
  examples, which help users who ask questions like them.
- Metrics: `nl2sql.heldout.execution_accuracy`, `nl2sql.heldout.valid_sql_rate`.

### Link validity weighted by rule (`eval-links.ts`)
The link sample is stratified by rule and leaves out generic links. `stratifiedSample` gives each rule a quota of
its proportional share with a floor of 8, then shuffles and keeps 100, so the floor is not guaranteed: the draw kept
7 to 33 links per rule (`duplicate_of` 7). Small rules such as `duplicate_of` (0.1% of non-generic edges) are
therefore over-represented. The pre-registered estimate is unweighted
(88/100 = 88.0%, author-verified labels). Weighting each rule by its share of the 13,194 non-generic edges gives
**84.9%** (95% CI 75.6%–91.1%; Wilson interval at the Kish effective sample size, 81). The ≥ 80% target is met on the
unweighted estimate, while the weighted interval includes 80%. `created_with` is the weakest rule (78.6% valid): shared
software links files that have nothing else in common. Metric: `links.valid_rate_weighted`
(`stratifiedProportion` in `packages/core/src/stats.ts`, unit-tested).

### Latency of the largest neighbourhoods (`eval-perf.ts`)
The random sample of 200 neighbourhoods has a median of 3 nodes, so its p95 says little about busy hubs. The 30 hubs
with the most edges, with generic values shown and 3 runs each, take p95 13 ms at a median of 44 nodes (max 67).
`neighborhood()` shows at most 12 files per hub, which bounds the result size. Metric:
`perf.largest_hubs_p95_ms`. Timings depend on the machine, so CI skips them.

### Identity v2 on a fresh sample (post-hoc confirmation)
v2 was designed after v1's errors on the original test sample, so its result there is optimistic. To measure it
without that bias, a **fresh** sample was drawn after all other results existed. Protocol, committed before any
label or prediction:
- **Sample** (`eval/scripts/sample-identity-confirm.ts`, seed 20261204): 100 blocked name pairs, disjoint from the
  test and development samples and stratified by Jaro-Winkler band like both
  (`eval/data/samples/name_pairs_confirm.json`).
- **Labels:** two independent AI annotators label every pair blind, following section 1 of the labeling guide.
  Gold labels are the items both agree on (`provisional-ai-consensus`), and κ is reported.
- **Criteria** (`eval/thresholds.json`, marked post-hoc): the proposal's two identity criteria applied to v2,
  namely accuracy ≥ 75% and higher accuracy than the rule baseline. F1 for "same" and an exact McNemar test are
  also reported, because "same" pairs are rare.
- **Run once:** Jev v2, Jev v1 and the rule baseline score the sample once. The model calls are recorded in
  `eval/cache`, so CI replays the result (`eval-identity-confirm.ts`).

**Result** (`eval/results/identity_confirm.md`). The two annotators agreed on all 100 pairs (κ = 1.0). Both are
instances of the same model family following the same guide, so this shows consistency, not independent proof.
12 of the 100 pairs are the same person.

| System | Accuracy (95% CI) | F1 for "same" |
|---|---|---|
| Jev v2 | 93.0% (86.3%–96.6%) | 0.74 |
| Jev v1 | 79.0% (70.0%–85.8%) | 0.51 |
| Rule baseline | 87.0% (79.0%–92.2%) | 0.48 |

Both post-hoc criteria are met: v2's accuracy is at least 75% and above the baseline's. The margin over the baseline
is not significant (exact McNemar p = 0.11; 8 pairs only v2 got right, 2 only the baseline got right). On F1 for
"same", which the imbalance makes the more telling measure, v2 is clearly ahead (0.74 against 0.48). v2 is
significantly better than v1 (p = 0.001). Always answering "different" would score 88.0%.

## User study (real participants)
Protocol: [`user-study-protocol.md`](user-study-protocol.md). Five participants (P1–P5; codes P90 and above were test
sessions and are excluded) each did three tasks with Shadowgraph and three with a spreadsheet of the same metadata
(`data/study/metadata.csv`), in Latin-square order, and filled in a SUS form for each tool. The `/study` page logged
the sessions in the production database; they were exported read-only to `eval/data/study/` (`events.json`,
`sus.json`), and `eval-study.ts` scores them against the committed answer keys (`eval/results/study.md`).

| Tool | Tasks | Median time | Fully correct | Mean F1 | Mean SUS | Gave up |
|---|---|---|---|---|---|---|
| Shadowgraph | 15 | 37 s | 14 (93%) | 0.99 | 92.0 | 0 |
| Spreadsheet | 15 | 32 s | 8 (53%) | 0.55 | 14.5 | 5 |

- "Gave up" counts answers of "I don't know". The five give-ups took 4–34 s, which lowers the spreadsheet's median
  time; over the answered tasks only, the medians are 37 s and 39 s.
- Of the answered tasks, 14 of 15 were fully correct with Shadowgraph and 8 of 10 with the spreadsheet (one of the 10
  was submitted blank and is scored as wrong, not as a give-up).
- P5 was added on 6 December 2026, after the v1.3.3 report; P1–P4 ran on 5 December.
- With five participants the results are descriptive; no significance test is reported.

### How the sessions ran (deviations from the protocol)
`eval-study.ts` measures the logged sessions (`sessionTiming` in `@sg/core`; `eval/results/study.md`):
- **Length:** each session lasted 5.2–9.8 min, from the first task's start to the last task's end. The protocol
  plans about 25 min, including 3 min of training before each tool's block and a SUS form after it.
- **Pause between the two tool blocks:** 30–149 s. That is too short for that training and a SUS form, so at least
  one of them happened at another time or was shortened.
- **Give-ups:** all five were with the spreadsheet, after 4, 6, 7, 10 and 34 s.
- **Debrief notes:** none were kept (`eval/data/study_notes.md` does not exist).

Short sessions and quick give-ups suggest the spreadsheet tasks were not attempted with full effort. The comparison
therefore likely favours Shadowgraph and may include demand effects. The report says so next to the results. A
repeat under the written protocol, with a minimum time per task, would be needed for a fair comparison.

## Limitations
- Labels were pre-annotated by AI and verified by one person, the author, who also built the system; no second
  human annotator was available. The author changed few agreed labels (5 of 381), so anchoring on the pre-filled
  labels cannot be ruled out; the blind spot-check (93.3% agreement without the AI labels) bounds it. The explanation
  ratings and the fresh identity sample are still AI consensus.
- The identity test sample is imbalanced (9 "same" of 100): accuracy is dominated by the majority class, so F1 and
  McNemar tests are reported alongside.
- Identity v2 was scored on the same test sample as v1, after v1's errors on it shaped v2, so v2's result there is
  optimistic. A fresh post-hoc sample confirms it (93.0% against 87.0% for the baseline). That sample's labels are
  AI consensus, and its margin over the baseline is not significant.
- 8 of the 30 NL-to-SQL test questions closely match a prompt example; the clean subset (22) is reported separately.
- Categorization from metadata alone tops out around 72% for every system (content would be needed for HTML/TXT pages).
- The user study is small (5 participants, three tasks per tool each) and its results are descriptive, without
  significance tests. Its sessions were shorter than the protocol, with quick give-ups on the spreadsheet (above), so
  the comparison likely favours Shadowgraph. Simulated users (AI personas) are reported separately and never merged with it; in rounds 1–2
  the personas did better with the spreadsheet baseline than with the app.
- v1.2 benchmarks:
  - The leaks are synthetic.
  - Attribution is measured only on authors with at least two files, since no metadata method can attribute a
    one-off author.
  - The grounding check is lexical: it catches invented names and numbers, not wrong but literal statements.
