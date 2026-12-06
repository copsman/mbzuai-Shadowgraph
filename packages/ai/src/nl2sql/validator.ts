import type * as LibPgQuery from "libpg-query";
import { ALLOWED_RELATIONS } from "./schemaCard";

// libpg-query starts loading its WASM build when the module is imported. Only /api/ask bundles that file on Vercel
// (next.config.ts), so the parser is loaded on first use: pages that import @sg/ai for anything else never touch
// it (#58).
let parser: Promise<typeof LibPgQuery> | undefined;
const loadParser = (): Promise<typeof LibPgQuery> => (parser ??= import("libpg-query"));

/** Functions model-generated SQL may call (allowlist, not denylist). */
export const ALLOWED_FUNCTIONS = new Set([
  "count",
  "sum",
  "avg",
  "min",
  "max",
  "lower",
  "upper",
  "coalesce",
  "nullif",
  "greatest",
  "least",
  "length",
  "char_length",
  "substring",
  "substr",
  "trim",
  "btrim",
  "ltrim",
  "rtrim",
  "left",
  "right",
  "position",
  "strpos",
  "split_part",
  "replace",
  "concat",
  "concat_ws",
  "round",
  "floor",
  "ceil",
  "ceiling",
  "abs",
  "date_part",
  "date_trunc",
  "extract",
  "to_char",
  "string_agg",
  "array_agg",
  "bool_or",
  "bool_and",
  "every",
  "row_number",
  "rank",
  "dense_rank",
  "percentile_cont",
  "jsonb_array_length",
  "jsonb_array_elements",
  "jsonb_extract_path_text",
  "initcap",
  "age",
  "make_date",
  "timezone",
]);

/**
 * Base tables and system catalogs a CTE name must never shadow. Every table the migrations create must be here;
 * `validator.test.ts` reads `packages/db/migrations/*.sql` and fails when one is missing.
 */
export const KNOWN_TABLES: ReadonlySet<string> = new Set([
  "files",
  "persons",
  "identities",
  "software",
  "devices",
  "edges",
  "identity_decisions",
  "flags",
  "llm_calls",
  "ask_log",
  "search_log",
  "study_events",
  "sus_responses",
  "pipeline_runs",
  "identity_feedback",
  "cases",
  "schema_migrations",
  "pg_roles",
  "pg_shadow",
  "pg_user",
  "pg_authid",
  "pg_tables",
  "pg_class",
  "pg_settings",
  "users",
]);

export type ValidationResult =
  { ok: true; sql: string; relations: string[] } | { ok: false; reason: string; detail?: string };

type Node = unknown;

function walk(node: Node, visit: (key: string, value: unknown) => string | null): string | null {
  if (Array.isArray(node)) {
    for (const v of node) {
      const r = walk(v, visit);
      if (r) return r;
    }
    return null;
  }
  if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      const r = visit(k, v) ?? walk(v, visit);
      if (r) return r;
    }
  }
  return null;
}

const names = (list: unknown): string[] =>
  Array.isArray(list)
    ? list.map((x) => (x as { String?: { sval?: string } }).String?.sval ?? "").filter(Boolean)
    : [];

/**
 * Layer (c) of the NL-to-SQL pipeline. Parses with the real PostgreSQL parser (libpg-query) and
 * accepts only a single read-only SELECT over the allowlisted views using allowlisted functions.
 * Returns the statement with a row limit enforced.
 */
export async function validateSql(input: string, maxRows = 200): Promise<ValidationResult> {
  const text = input.trim().replace(/;\s*$/, "");
  if (!text) return { ok: false, reason: "empty" };
  const { parse } = await loadParser(); // a parser that cannot load is an error, not invalid SQL
  let tree: { stmts?: { stmt: Record<string, unknown> }[] };
  try {
    tree = (await parse(text)) as typeof tree;
  } catch (err) {
    return { ok: false, reason: "syntax_error", detail: String((err as Error).message) };
  }
  const stmts = tree.stmts ?? [];
  if (stmts.length !== 1) return { ok: false, reason: "multiple_statements" };
  const top = stmts[0]!.stmt;
  const select = top.SelectStmt as Record<string, unknown> | undefined;
  if (!select) return { ok: false, reason: "not_select", detail: Object.keys(top)[0] };
  if (select.intoClause) return { ok: false, reason: "select_into" };

  const cteNames = new Set<string>();
  walk(top, (k, v) => {
    if (k === "CommonTableExpr") cteNames.add(String((v as { ctename?: string }).ctename));
    return null;
  });
  // CTE names are not scoped here, so a CTE must not shadow any other relation name: only names that are
  // neither an allowlisted view nor a table in KNOWN_TABLES are accepted (a nested `WITH persons AS ...` is
  // rejected). KNOWN_TABLES is checked against the migrations by a test, so a new table cannot be missed.
  for (const c of cteNames)
    if (c.startsWith("v_") || !/^[a-z_][a-z0-9_]*$/.test(c) || KNOWN_TABLES.has(c))
      return { ok: false, reason: "cte_shadows_relation", detail: c };
  const relations = new Set<string>();
  const problem = walk(top, (k, v) => {
    if (k.endsWith("Stmt") && k !== "SelectStmt") return `forbidden_statement:${k}`;
    if (k === "lockingClause") return "locking_clause";
    if (k === "RangeFunction") return "function_in_from";
    if (k === "RangeVar") {
      const rv = v as { relname?: string; schemaname?: string; catalogname?: string };
      if (rv.catalogname || (rv.schemaname && rv.schemaname !== "public"))
        return `forbidden_schema:${rv.schemaname}`;
      const rel = String(rv.relname);
      if (cteNames.has(rel)) return null;
      if (!(ALLOWED_RELATIONS as readonly string[]).includes(rel))
        return `forbidden_relation:${rel}`;
      relations.add(rel);
    }
    if (k === "FuncCall") {
      const fn = names((v as { funcname?: unknown }).funcname);
      const name = fn[fn.length - 1]?.toLowerCase() ?? "";
      const schema = fn.length > 1 ? fn[0]!.toLowerCase() : null;
      if ((schema && schema !== "pg_catalog") || !ALLOWED_FUNCTIONS.has(name))
        return `forbidden_function:${fn.join(".")}`;
    }
    return null;
  });
  if (problem) {
    const [reason, detail] = problem.split(":");
    return { ok: false, reason: reason!, detail };
  }
  if (!relations.size) return { ok: false, reason: "no_allowed_relation" };
  const limited = select.limitCount
    ? `SELECT * FROM (${text}) AS q LIMIT ${maxRows}`
    : `${text}\nLIMIT ${maxRows}`;
  return { ok: true, sql: limited, relations: [...relations] };
}
