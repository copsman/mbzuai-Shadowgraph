/**
 * Mechanical check that a few-shot example does not give away a test question (post-hoc, 4 Dec 2026).
 *
 * An example and a test question overlap when either
 *  - their questions share at least half of their content words (Jaccard >= 0.5), or
 *  - their SQL has the same shape: the views used, the key columns (filtered, joined on a value, or grouped) and
 *    whether it aggregates or groups. Views and key columns match when one set contains the other and, for key
 *    columns, they share at least one column (or neither has any).
 *
 * Literal values are ignored, so "Canon" and "Nikon" count as the same filter. The rule is deliberately broad: it
 * must flag every pair in the manual overlap list (eval/data/nl2sql/fewshot_overlap.json), and the held-out
 * examples must flag none of the 30 test questions. Both are unit-tested.
 */
export const VIEWS = ["v_files", "v_people", "v_file_people", "v_file_links", "v_flags"] as const;

/** Every column of the five views (packages/ai/src/nl2sql/schemaCard.ts). */
export const COLUMNS = [
  "file_id",
  "file_name",
  "ext",
  "file_type",
  "size_bytes",
  "sha256",
  "title",
  "author",
  "last_modified_by",
  "company",
  "software",
  "producer",
  "camera_make",
  "camera_model",
  "page_count",
  "revision",
  "created_at",
  "modified_at",
  "category",
  "person_id",
  "name",
  "normalized_name",
  "is_generic",
  "file_count",
  "identity_id",
  "identity_name",
  "role",
  "generic",
  "file_a",
  "file_b",
  "link_type",
  "evidence",
  "flag",
  "detail",
] as const;

const STOPWORDS = new Set(
  "the and are was were which what who how many much with that their there this for from have has had any all its his her him into than more most does did can per each other another under one".split(
    " ",
  ),
);

export interface SqlShape {
  views: Set<string>;
  keys: Set<string>;
  aggregate: boolean;
  grouped: boolean;
}

/** Lower-case words of 3+ letters, without stopwords. */
export function contentWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((w) => w.length >= 3 && !STOPWORDS.has(w)),
  );
}

export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  const union = new Set([...a, ...b]);
  if (union.size === 0) return 0;
  let both = 0;
  for (const x of a) if (b.has(x)) both++;
  return both / union.size;
}

const columnsIn = (text: string) =>
  COLUMNS.filter((c) => new RegExp(`(?<![a-z0-9_])${c}(?![a-z0-9_])`).test(text));

/** Text after each `keyword` up to the next clause boundary. */
function clauses(sql: string, keyword: RegExp, end: RegExp): string[] {
  const out: string[] = [];
  for (const m of sql.matchAll(keyword)) {
    const rest = sql.slice(m.index + m[0].length);
    const stop = rest.search(end);
    out.push(stop === -1 ? rest : rest.slice(0, stop));
  }
  return out;
}

export function sqlShape(sql: string): SqlShape {
  const s = sql.toLowerCase().replace(/'(?:[^']|'')*'/g, "''");
  const boundary = /\b(?:select|group\s+by|order\s+by|having|limit|union)\b/;
  const parts = [
    ...clauses(s, /\bwhere\b/g, boundary),
    ...clauses(s, /\bgroup\s+by\b/g, /\b(?:select|order\s+by|having|limit|union)\b|\)/),
    // a join condition on a literal value (e.g. "ON ... AND g.flag = ''") is a filter too
    ...clauses(s, /\bon\b/g, /\b(?:join|where|group\s+by|order\s+by|limit|union)\b/).filter((c) =>
      c.includes("''"),
    ),
  ];
  return {
    views: new Set(VIEWS.filter((v) => new RegExp(`\\b${v}\\b`).test(s))),
    keys: new Set(parts.flatMap(columnsIn)),
    aggregate: /\b(?:count|sum|avg|min|max)\s*\(/.test(s),
    grouped: /\bgroup\s+by\b/.test(s),
  };
}

const nested = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  [...a].every((x) => b.has(x)) || [...b].every((x) => a.has(x));
const shares = (a: ReadonlySet<string>, b: ReadonlySet<string>) => [...a].some((x) => b.has(x));

export function sameShape(a: SqlShape, b: SqlShape): boolean {
  const keysMatch =
    (a.keys.size === 0 && b.keys.size === 0) || (shares(a.keys, b.keys) && nested(a.keys, b.keys));
  return (
    nested(a.views, b.views) && keysMatch && a.aggregate === b.aggregate && a.grouped === b.grouped
  );
}

export interface Example {
  q: string;
  sql: string;
}
export interface TestQuestion {
  id: string;
  question: string;
  gold_sql: string;
}
export interface OverlapHit {
  id: string;
  example: number; // 1-based, as in fewshot_overlap.json
  text: number;
  shape: boolean;
}

/** Every (test question, example) pair that overlaps, by question similarity or SQL shape. */
export function findOverlaps(
  examples: readonly Example[],
  questions: readonly TestQuestion[],
  minText = 0.5,
): OverlapHit[] {
  const hits: OverlapHit[] = [];
  for (const q of questions) {
    const qWords = contentWords(q.question);
    const qShape = sqlShape(q.gold_sql);
    examples.forEach((e, i) => {
      const text = Math.round(jaccard(qWords, contentWords(e.q)) * 100) / 100;
      const shape = sameShape(qShape, sqlShape(e.sql));
      if (text >= minText || shape) hits.push({ id: q.id, example: i + 1, text, shape });
    });
  }
  return hits;
}
