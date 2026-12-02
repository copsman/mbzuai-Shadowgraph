# Developing Shadowgraph with AI coding agents

This project was built by one person working with an AI coding agent, Claude Code. The course teaches coding
agents as part of software engineering, so this note records:
- how the agent was used;
- which guardrails made its work trustworthy;
- what went wrong and how it was caught.

## Division of work

| The person decided | The agent did, under review |
|---|---|
| scope and requirements (proposal, professor feedback) | turning requirements into user stories, acceptance criteria and a plan |
| design choices offered as options (Jev as the primary model, hosting, graph library, scenarios, themes) | implementation, tests, CI, deployment steps |
| integrity rules (disclosed AI labels, real participants only, pre-registered thresholds) | running evaluations, writing results with confidence intervals |
| merges to `main`, releases, what to cut when time is short | pull requests, release notes, documentation, handover |
| verifying evaluation labels; running the user study | preparing sheets, the study app, protocol and analysis scripts |

## How the agent was used

1. **Plan mode first.** Each phase began with a written plan: context, decisions, files, verification. The
   person approved it before any code was written (the v1.1 plan is in the PR history). Open questions went to
   the person as multiple-choice decisions, not guesses.
2. **Skills.**
   - The vendor's TypeSafe skill shaped every Jev question: judgments from the model, decisions in code,
     versioned wording.
   - Project skills (`.claude/skills`) now encode the project's own conventions, so the next agent does not
     relearn them.
3. **Subagents** for independent work:
   - two blind AI annotators, whose agreement is reported as κ;
   - simulated-user personas, a different persona per run;
   - a code-review pass with a fresh context.

   Their output is always disclosed as AI-made.
4. **Tests as the specification.**
   - Pure logic has unit and property tests.
   - SQL runs against real PostgreSQL.
   - The UI has Playwright e2e tests.
   - Since v1.1, CI rejects a `feat`/`fix` PR that changes code without tests, and builds run only after the
     tests pass.
5. **Record/replay cache.** Every model call is cached by provider, model, prompt version and input. Anyone,
   including CI, can reproduce every AI-dependent number without API keys. A changed prompt fails CI until it
   is deliberately re-recorded.
6. **Provenance.** Agent branches start with the agent's name (`claude/feat/…`). Commits carry a
   `Co-Authored-By` trailer, and PRs are labelled `author:agent`. History shows what the agent did.

## What went wrong, and what caught it

| Problem | Caught by | Outcome |
|---|---|---|
| Date validation accepted 31 February | unit test | fixed before merge |
| Union-find merged different people through one shared login | error analysis of the identity sample | cannot-link constrained clustering (ADR-004) |
| Grounding check let "12" pass because the evidence contained "2012" | adversarial unit test | whole-number matching (#31) |
| Eight security and robustness defects (open redirect, CTE shadowing in the SQL validator, header spoofing, …) | AI code review with a fresh context, each finding verified | fixed with regression tests (#29–#36) |
| File pages hid most of a work session | simulated users (round 1) | recursive session query; round 2 confirmed (#37) |
| Evaluation replay differed between machines | CI `git diff` on `metrics.json` | C.UTF-8 collation and canonical ordering (#38) |
| A simulated round ran against a stale server build | inconsistent logs | round re-run; pitfall documented in the handover |
| Jev v1 missed the pre-registered identity target (did not beat the rule baseline) | pre-registered gate | reported as a miss; v2 developed **only** on a separate dev sample and reported as post-hoc |
| The agent merged two PRs whose Vercel deployment had failed; CI was green | the user, looking at Vercel | `pnpm repo:merge-ready` checks commit statuses as well as check runs; merging requires READY (#55) |
| A page logged a missing-WASM error in production only; local builds have every file | the post-merge check of Vercel runtime errors (added after the incident above) | lazy parser import plus a regression test (#58); the deploy skill now explains how Vercel bundles each route |
| A random property test (`normalizeName` idempotency) failed one build in many | the property test itself, on a new random seed | fixed with a regression test for the shrunk counterexample; flaky-looking failures are investigated, not re-run |
| Two defects in the grounding check rejected faithful AI text; in production, about 90% of case summaries fell back to the template | the post-hoc grounding benchmark, run on the recorded model outputs | checker fixed with regression tests; first-run numbers kept, and a fresh confirmation sample reported (90–92%, a miss) instead of the optimistic corrected rerun |
| Benchmark results depended on database row order and identity ids, so the same code gave different leads on another machine | CI's keyless replay (a cache miss); reproduced by rebuilding a fresh database exactly as CI does | ordered queries, ties broken by name and file id, a property test that shuffles input rows; local and CI now byte-identical |
| `/graph` and `/people/review` were listed as accessibility-scanned but were not | writing up the v1.2 accessibility results | both pages added to the light and dark axe scans |
| Agent tokens could not create tags or releases | GitHub API refusal | releases moved into a repository workflow, which is better practice anyway |

## Lessons

- **An agent optimises what it can measure, so fix the measures first.** Thresholds committed before
  results, a dev/test split and a CI regression gate stopped "metric gaming", even accidental.
- **Make the agent prove it, not claim it.** CI, replayable evaluations and e2e tests turned "done" into a
  checkable statement.
- **Fresh context finds different bugs.** Separate review and simulated-user subagents found real defects the
  implementing session had missed.
- **Integrity has to be designed in.** AI-produced labels and simulated users are useful, but only when they
  are disclosed, verified by a person and kept apart from human data.
- **Measure the measuring tool.** The first grounding run "failed" mostly because the checker was wrong. Fixing
  the checker and then reporting the same sample would have looked like success. Keeping the first numbers and
  confirming on fresh data kept the result honest.
- **Write the knowledge down for the next agent.** `AGENTS.md`, the skills and this handover replace chat
  history that the next session will not have.
