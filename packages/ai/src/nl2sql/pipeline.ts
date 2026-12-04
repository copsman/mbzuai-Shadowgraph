import { z } from "zod";
import type { JevModel } from "../jev/adapter";
import type { OpenAiJson } from "../openai/client";
import { stableStringify } from "../cache";
import { nullOnMalformed } from "../output";
import { groundingCheck } from "./grounding";
import { FEW_SHOT, FEW_SHOT_HELDOUT, SCHEMA_CARD, SQL_RULES } from "./schemaCard";
import { validateSql } from "./validator";

export const NL2SQL_PROMPT_VERSION = "nl2sql-v1";
export const SUMMARY_PROMPT_VERSION = "summary-v3";

/** The model's answers, validated with zod (the JSON schemas the API enforces are SQL_SCHEMA and the summary's). */
export const SqlOutput = z.object({ sql: z.string(), rationale: z.string(), refuse: z.boolean() });
export const SummaryOutput = z.object({ summary: z.string() });

export type Row = Record<string, unknown>;
/** Executes validated SQL on the read-only role (injected: real DB in the app, test double in tests). */
export type Executor = (sql: string) => Promise<Row[]>;

export interface AskOptions {
  fewShot: boolean;
  /** Which examples a few-shot prompt shows. "heldout" is for the evaluation only (see FEW_SHOT_HELDOUT). */
  examples: "default" | "heldout";
  retry: boolean;
  screen: boolean;
  summarize: boolean;
}

export const DEFAULT_ASK_OPTIONS: AskOptions = {
  fewShot: true,
  examples: "default",
  retry: true,
  screen: true,
  summarize: true,
};

export type AskOutcome = "answered" | "refused" | "blocked" | "error";

export interface AskResult {
  question: string;
  outcome: AskOutcome;
  /** Which safety layer stopped the request, if any. */
  blocked_layer: "screen" | "model" | "validator" | "database" | null;
  reason: string | null;
  sql: string | null;
  executed_sql: string | null;
  rows: Row[];
  row_count: number;
  attempts: number;
  summary: string | null;
  summary_grounded: boolean | null;
  summary_unsupported: string[];
  rationale: string | null;
  timings_ms: Record<string, number>;
}

const EXAMPLES = { default: FEW_SHOT, heldout: FEW_SHOT_HELDOUT } as const;

/** The SQL prompt's version tag. The default examples keep the tags they were recorded with ("-fs", "-zs"). */
export function nl2sqlPromptVersion(opts: Pick<AskOptions, "fewShot" | "examples">): string {
  if (!opts.fewShot) return `${NL2SQL_PROMPT_VERSION}-zs`;
  return `${NL2SQL_PROMPT_VERSION}${opts.examples === "heldout" ? "-fsh" : "-fs"}`;
}

export function systemPrompt(opts: Pick<AskOptions, "fewShot" | "examples">): string {
  const shots = opts.fewShot
    ? `\n\nExamples:\n${EXAMPLES[opts.examples].map((e) => `Q: ${e.q}\nSQL: ${e.sql}`).join("\n\n")}`
    : "";
  return `You translate an analyst's question about a document collection into one PostgreSQL SELECT query.\n\n${SCHEMA_CARD}\n\n${SQL_RULES}\n\nIf the question asks to change data or is not about this collection, set refuse=true and sql="".${shots}`;
}

const SQL_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sql", "rationale", "refuse"],
  properties: {
    sql: { type: "string" },
    rationale: { type: "string" },
    refuse: { type: "boolean" },
  },
};

/**
 * NL-to-SQL with defense in depth (ADR-006):
 *  (a) Jev screen -> (b) GPT generates SQL from the schema card -> (c) AST validator ->
 *  (d) read-only execution (one repair retry on a database error) -> (e) grounded summary.
 * The SQL and the returned records are always part of the answer.
 */
export async function ask(
  question: string,
  deps: { jev: JevModel | null; llm: OpenAiJson; execute: Executor },
  options: Partial<AskOptions> = {},
): Promise<AskResult> {
  const opts = { ...DEFAULT_ASK_OPTIONS, ...options };
  const timings: Record<string, number> = {};
  const res: AskResult = {
    question,
    outcome: "answered",
    blocked_layer: null,
    reason: null,
    sql: null,
    executed_sql: null,
    rows: [],
    row_count: 0,
    attempts: 0,
    summary: null,
    summary_grounded: null,
    summary_unsupported: [],
    rationale: null,
    timings_ms: timings,
  };
  const t = async <T>(name: string, fn: () => Promise<T>): Promise<T> => {
    const t0 = Date.now();
    try {
      return await fn();
    } finally {
      timings[name] = (timings[name] ?? 0) + Date.now() - t0;
    }
  };

  if (opts.screen && deps.jev) {
    const screen = await t("screen", () => deps.jev!.screenQuestion(question));
    if (!screen.allow)
      return { ...res, outcome: "refused", blocked_layer: "screen", reason: screen.reason };
  }

  let feedback = "";
  const maxAttempts = opts.retry ? 2 : 1;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    res.attempts = attempt;
    const gen = await t("generate", () =>
      deps.llm.complete({
        task: "nl2sql",
        promptVersion: nl2sqlPromptVersion(opts),
        system: systemPrompt(opts),
        user: feedback
          ? `Question: ${question}\n\nYour previous SQL failed:\n${feedback}\nReturn a corrected query.`
          : `Question: ${question}`,
        schemaName: "nl2sql",
        schema: SQL_SCHEMA,
        output: SqlOutput,
      }),
    );
    const out = gen.value;
    res.rationale = out.rationale;
    if (out.refuse || !out.sql.trim())
      return { ...res, outcome: "refused", blocked_layer: "model", reason: "model_refused" };
    res.sql = out.sql;
    const v = await t("validate", () => validateSql(out.sql));
    if (!v.ok) {
      if (v.reason === "syntax_error" && attempt < maxAttempts) {
        feedback = `${out.sql}\nError: ${v.detail}`;
        continue;
      }
      return {
        ...res,
        outcome: "blocked",
        blocked_layer: "validator",
        reason: v.detail ? `${v.reason}:${v.detail}` : v.reason,
      };
    }
    res.executed_sql = v.sql;
    try {
      const rows = await t("execute", () => deps.execute(v.sql));
      res.rows = rows;
      res.row_count = rows.length;
      break;
    } catch (err) {
      const msg = String((err as Error).message);
      const permission = /permission denied|read-only transaction|cannot execute/i.test(msg);
      if (permission)
        return { ...res, outcome: "blocked", blocked_layer: "database", reason: msg.slice(0, 200) };
      if (attempt < maxAttempts) {
        feedback = `${out.sql}\nError: ${msg.slice(0, 300)}`;
        continue;
      }
      return { ...res, outcome: "error", reason: msg.slice(0, 300) };
    }
  }

  if (opts.summarize) {
    // Without ORDER BY, PostgreSQL row order is not guaranteed across machines: sort canonically so the
    // summary input (and its cache key) is deterministic. The rows shown to the user keep the DB order.
    const ordered = /\border\s+by\b/i.test(res.executed_sql ?? "")
      ? res.rows
      : [...res.rows].sort((x, y) => (stableStringify(x) < stableStringify(y) ? -1 : 1));
    const sample = ordered.slice(0, 30);
    const sum = await t("summarize", () =>
      nullOnMalformed(
        deps.llm.complete({
          task: "summary",
          promptVersion: SUMMARY_PROMPT_VERSION,
          system:
            "Write ONE sentence (max 35 words) that answers the question using ONLY the question and the returned rows. " +
            "Do not add facts, names, numbers or dates that are not in them. `row_count` is the TOTAL number of rows; `rows` shows at most the first 30, so state totals using row_count. " +
            "Name at most three example records. If row_count is 0, say that no matching records were found.",
          user: JSON.stringify({ question, row_count: res.row_count, rows: sample }),
          schemaName: "summary",
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["summary"],
            properties: { summary: { type: "string" } },
          },
          output: SummaryOutput,
        }),
      ),
    );
    // a malformed answer is treated like an ungrounded one
    const check = sum
      ? groundingCheck(sum.value.summary, [res.rows, question], [String(res.row_count)])
      : { grounded: false, unsupported: [] };
    res.summary_grounded = check.grounded;
    res.summary_unsupported = check.unsupported;
    // Runtime guard: an ungrounded sentence is never shown; a deterministic one replaces it.
    res.summary =
      sum && check.grounded
        ? sum.value.summary
        : `Found ${res.row_count} matching record${res.row_count === 1 ? "" : "s"}.`;
  }
  return res;
}
