---
name: run-evaluations
description: Run, add or report Shadowgraph evaluations (extraction, links, identity/category decisions, NL-to-SQL, explanations, performance, ablation, user study, simulated users, new-feature benchmarks) with the record/replay cache and the regression gate. Use before reporting any number, when adding a benchmark, or when CI's metrics diff fails.
---

# Evaluations

**Method:** see `docs/evaluation.md`.

**Inputs and outputs:**
- Thresholds: `eval/thresholds.json`, **pre-registered (commit cfafadc), never edited to pass**.
- Results: `eval/results/<name>.json|md` plus `metrics.json`, the flat metric map that CI gates.

## Commands

```bash
AI_CACHE_MODE=replay pnpm eval:all --skip-perf   # everything except timing, no API keys
pnpm eval:gate                                   # fails on regression vs committed metrics.json
pnpm eval:targets                                # pre-registered threshold attainment → eval/results/targets.md
pnpm eval:<name>                                 # one evaluation (see package.json)
```

Some evaluations stay outside `eval:all`:
- `eval:perf`: timing, machine-dependent.
- `eval-latency.ts`: live cost and latency; needs keys and cannot be replayed by design.
- `eval:study`: real participants only.
- `eval:simulated`: agent personas.

## Adding an evaluation (e.g. a new feature benchmark)

1. **Pre-register.** Write down the metric, the sample and the success criterion before running it. For new
   features after v1.0, add a `post_hoc: true` entry under the feature in `eval/thresholds.json`, in a commit
   **before** the first results. The report calls these post-hoc.
2. **Sample** with a fixed seed (`packages/core/src/random.ts`) and commit the sample file under
   `eval/data/samples/`. Keep separate dev and test samples if anything will be tuned.
3. **Script:** `eval/scripts/eval-<name>.ts`. Use `lib.ts` helpers (`writeResult`, `writeMarkdown`,
   `readJson`) and `@sg/core` statistics:
   - `wilson` for proportions with 95% CIs
   - `mcnemarExact` for paired system comparisons
   - `cohenKappa` for agreement
   - `expectedCalibrationError` for calibration
   - `percentile`
4. **Make it deterministic:** canonical sort before output, no timestamps in `metrics.json`, model calls through
   the cache. Register it in `run-all.ts` if it is replayable and add a `pnpm eval:<name>` script.
5. **Test it:** unit-test any new scoring function (`eval/scripts/*.test.ts` or `packages/core/test`).
6. **Record:** `AI_CACHE_MODE=auto` with keys once, then commit `eval/cache/`.
7. **Report:** give the numbers with CIs and n, the label source (provisional AI consensus vs author-verified),
   failures, and a baseline comparison.

## Integrity

- Results that miss a target are reported as misses.
- Never mix simulated and human data.
- When the author's verified labels exist (`eval/data/verified/*.xlsx` →
  `python3 eval/scripts/import_verified.py` → `eval/data/gold/`), the scripts switch automatically. Re-run
  everything and say which label source each number uses.
