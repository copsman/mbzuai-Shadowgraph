# User study protocol (usefulness check, proposal §4)

**Goal.** Indicative comparison of Shadowgraph with a standard alternative on three connection-finding tasks:
time per task, answer correctness and perceived usability (SUS). Reported as *indicative* (3–5 participants).

**Design.** Within-subjects, two conditions, two parallel task sets of equal difficulty (A and B), counterbalanced
with a Latin square (assigned automatically from the participant code):

| Code | Block 1 | Block 2 |
|---|---|---|
| P1, P5 | Shadowgraph + set A | Spreadsheet + set B |
| P2 | Spreadsheet + set A | Shadowgraph + set B |
| P3 | Shadowgraph + set B | Spreadsheet + set A |
| P4 | Spreadsheet + set B | Shadowgraph + set A |

**Baseline condition.** `data/study/metadata.csv`: the same metadata for all 19,554 parsed files, opened in
Excel or Google Sheets (sort, filter and find allowed). This is a *stronger* baseline than a plain file browser
(the proposal's wording) because it exposes every metadata field at once; we report this change.

**Tasks** (`packages/core/src/study.ts`; gold answers derived from raw metadata, not from Shadowgraph's inferences):
identity (all files by one person under any spelling), batch (files produced in the same work session as a given
file), duplicate (exact copy of a given file).

**Participants.** 3–5 adults (classmates/colleagues), no prior exposure to the project. Participation is voluntary;
no personal data is recorded — only the participant code (P1…P5), timestamps, typed answers and SUS ratings.

## Session script (~25 minutes, one laptop, two browser tabs)
1. **Consent (1 min).** Read: "This session compares two ways of finding connections between files. We record only
   your answers, times and questionnaire ratings under a code, not your name. You can stop at any time." Continue only
   on verbal agreement.
2. **Setup.** Tab 1: `https://shadowgraph-blond.vercel.app/study`, logged in with the *study* account; enter the code.
   Tab 2: the tool for the current block (Shadowgraph logged in, or the CSV in a spreadsheet).
3. **Training (3 min per tool, before its block).** Show, on an unrelated example: Shadowgraph search, a file page,
   a person page, the graph (click a link to see its evidence) and Ask; or spreadsheet sort/filter/find.
4. **Block 1.** For each task: the participant clicks *Start task* (timer starts on the server), works in tab 2,
   types file names in the answer box and clicks *Submit answer*. Time limit 5 minutes per task: at 5 minutes, ask
   them to submit what they have. The facilitator answers only questions about how to use the tool, never about the
   answer.
5. **Questionnaire.** The 10-item SUS appears after the block's third task; the participant completes it.
6. **Block 2** with the other tool and the other task set (training first), then its SUS.
7. **Debrief (2 min).** Ask for one thing that helped and one that hindered; note anonymously in `eval/data/study_notes.md`.

## Analysis
`pnpm eval:study` reads `study_events` and `sus_responses` from the database, scores answers with `scoreAnswer`
(precision/recall of file names), and reports per condition: median time per task, share fully correct, mean F1
and mean SUS. With n ≤ 5 we report descriptive statistics only (no significance tests).
Simulated-user agent runs (if any) are reported separately and never mixed with these data.
