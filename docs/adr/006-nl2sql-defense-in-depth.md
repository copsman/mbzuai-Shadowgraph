# ADR-006: Natural-language questions with defense in depth

**Status:** accepted · **Requirements:** US-8, US-9 · responds to proposal feedback

**Decision.** Five layers (`packages/ai/src/nl2sql/pipeline.ts`):
(a) Jev screen — three Nouls (asks to modify? about the collection? tries to override?);
(b) GPT generates `{sql, rationale, refuse}` from a schema card of five curated views plus 8 examples;
(c) validator — the real PostgreSQL parser (libpg-query) must yield one SELECT over allowlisted views and
allowlisted functions, no SELECT INTO / locking / FROM-functions; a row LIMIT is enforced;
(d) execution as role `sg_readonly` (SELECT on the views only, `default_transaction_read_only`, 3 s timeout), with
one repair retry on a SQL error;
(e) a one-sentence summary generated from the returned rows and checked by `groundingCheck`; an ungrounded
sentence is replaced by a deterministic one. The SQL and records are always shown. Every question is logged
(`ask_log`, with the layer that stopped it).

**Why several layers.** Each covers another's gap: the layer tests show the database role alone still lets any role
read system catalogs (`pg_roles`, `information_schema`), which only the validator stops; the validator alone
cannot stop a model from misreading intent, which the screen and model refusal handle.

**Alternatives considered.**
- *Validator only* (rejected: a valid SELECT can still answer a different question than the one asked, and the
  validator cannot see intent; the screen and the model's refusal cover that).
- *Read-only role only* (rejected: the layer tests show the role alone still reads system catalogs).
- *No generated SQL: fixed query templates* (rejected: covers only the questions someone anticipated, so the
  plain-English questions of US-8 would shrink to a menu).
- *Let the model answer from retrieved rows without SQL* (rejected: the answer could not be checked against an
  exact query, and counts over 19,726 files do not fit in a prompt).
