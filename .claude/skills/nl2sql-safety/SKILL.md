---
name: nl2sql-safety
description: Change the plain-English question feature (Ask / NL-to-SQL) safely — schema card, SQL generation prompt, AST validator, read-only role, grounded summary. Use for any change in packages/ai/src/nl2sql, the query views, the sg_readonly role, or when a question is answered wrongly or an attack gets through.
---

# NL-to-SQL with defence in depth (ADR-006, ADR-007)

Pipeline (`packages/ai/src/nl2sql/pipeline.ts`, `ask()`):

1. **Screen:** a Jev question (`nlScreenQuestions`) refuses requests that are not read-only questions about the
   collection.
2. **Generate:** GPT writes SQL from `SCHEMA_CARD` + `SQL_RULES` + `FEW_SHOT` (`schemaCard.ts`) against **only**
   the five views `v_files`, `v_people`, `v_file_people`, `v_file_links`, `v_flags` (migration 002).
3. **Validate:**
   - `validateSql()` (`validator.ts`) parses the SQL with libpg-query (the real PostgreSQL parser).
   - It accepts one SELECT, allowlisted relations and functions only, and no CTE that shadows a real relation.
   - It enforces a row limit.
4. **Execute** as `sg_readonly`: SELECT on the views only, a read-only transaction, `statement_timeout` 3 s. One
   repair retry runs when the database reports an error.
5. **Summarise:** a one-sentence GPT summary passes `groundingCheck()` (`grounding.ts`), so every number,
   quoted value and name must appear in the returned rows. Otherwise a deterministic fallback sentence is
   shown.
6. **Log:** every question goes to `ask_log` with its outcome and the blocking layer.

The SQL and the rows are always shown to the user.

## Rules

- Never let model output reach the database without `validateSql`, and never run it as `sg_app`.
- New views or columns need: the migration, the `ALLOWED_RELATIONS` and `SCHEMA_CARD` updates, a validator
  test, and gold questions that use them.
- A prompt change bumps `NL2SQL_PROMPT_VERSION` / `SUMMARY_PROMPT_VERSION` and requires re-recording the cache.

## Tests and evaluation

- **Unit tests:** `packages/ai/test/validator.test.ts` and the grounding tests. Add every new bypass you can
  think of as a failing case first.
- **Integration:** read-only role security tests (`*.int.test.ts`): writes, `pg_sleep`, catalog access and
  `set role` must all fail.
- **Evaluation:** `pnpm eval:nl2sql` covers 30 gold questions (execution accuracy by difficulty), 15
  adversarial prompts with and without the screen, 24 malicious SQL statements per layer, and summary
  grounding. Gold questions live in `eval/data/nl2sql/*.json`. Add questions for new features, and report them
  as post-hoc.
