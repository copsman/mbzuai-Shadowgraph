---
name: simulated-users
description: Run agent personas ("simulated users") against the Shadowgraph UI to find usability problems and compare task completion — always labelled simulated and never merged with the real user study. Use for UX regression checks after UI changes or when the user study protocol tasks change.
---

# Simulated users (agent personas — not human data)

**Purpose:** cheap, repeatable usability probing before and after a change. In round 1 the personas found
that file pages did not show the whole work session; the fix was verified in round 2. These runs are **not**
a user study and are reported separately with the label *simulated*.

## Tools

- `scripts/sim/browser.cjs`: drives one persistent Chromium like a person would. Each action is logged as
  JSONL to `$SIM_LOG`. Commands: `start | open <path> | click <text> | fill <label> <value> | press <key> |
  read | links | stop`.
- `scripts/sim/sheet.py`: the spreadsheet condition (filter / find / sort / near over `data/study/metadata.csv`, the human study's baseline).
- `scripts/sim/mark.py start|end <task> [answer]`: task boundaries in the log.
- Tasks and gold answers: `STUDY_TASKS` in `packages/core/src/study.ts`. Latin-square orders: `ORDERS`.

## Running a round

1. Build and start the app on port 3200 with login disabled for the persona (`AUTH_MODE=none`), from a fresh
   build (`pkill -f next-server` first).
2. For each persona, start a **separate** subagent with:
   - a short persona description (role, experience);
   - the task list in its Latin-square order;
   - only the two tools (browser for the Shadowgraph condition, sheet for the spreadsheet condition) and
     `SIM_LOG=eval/data/simulated/roundN/S<k>.jsonl`.
   
   Do not show it the gold answers or the code.
3. `pnpm eval:simulated` writes `eval/results/simulated_users.json|md`: actions per task, time, correctness by
   condition and round.
4. Report usability findings as issues (`type:bug`, "found by: simulated user"). Fix them with tests, then run
   a new round with fresh personas.

## Never

- Write simulated sessions into `study_events` or `eval/data/study/`.
- Describe the results as participants, users or a study without the word *simulated*.
