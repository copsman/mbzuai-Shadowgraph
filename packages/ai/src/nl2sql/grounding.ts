/**
 * Deterministic grounding check for generated text (ADR-007): every number and every quoted or
 * capitalized multi-word phrase in `text` must occur in the supporting values. Used both at
 * runtime (ungrounded summaries are replaced) and as the evaluation metric.
 */
export function groundingCheck(
  text: string,
  support: unknown[],
  extraAllowed: string[] = [],
): { grounded: boolean; unsupported: string[] } {
  const hay = support
    .map((v) => flatten(v))
    .join(" \u0001 ")
    .toLowerCase();
  const allowed = new Set(extraAllowed.map((x) => x.toLowerCase()));
  const unsupported: string[] = [];
  // Identifiers that mix letters and digits ("DC260", "V01.00", "NSIAD-00-70") are checked as whole tokens, so
  // the "00" of a quoted version string is not taken for a separate number, and a near-miss ("DC26") still fails.
  const IDENT = /\b[A-Za-z][A-Za-z-]*\d[\w.-]*?(?=[^\w.-]|[.-](?![\w])|$)/g;
  for (const id of text.match(IDENT) ?? []) {
    const p = id.toLowerCase();
    if (allowed.has(p)) continue;
    const re = new RegExp(`(^|[^a-z0-9])${p.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&")}(?![a-z0-9])`);
    if (!re.test(hay)) unsupported.push(id);
  }
  const numbers = text.replace(IDENT, " ").match(/\b\d[\d,]*(?:\.\d+)?\b/g) ?? [];
  for (const n of numbers) {
    const plain = n.replace(/,/g, "");
    if (allowed.has(plain)) continue;
    // whole-number match: "12" must not be supported by "2012"
    const re = new RegExp(
      `(^|[^0-9.])(${plain.replace(".", "\\.")}|${n.replace(/[.,]/g, (c) => "\\" + c)})(?![0-9])`,
    );
    if (!re.test(hay)) unsupported.push(n);
  }
  // Quoted values: double quotes only (apostrophes are not quotes). A segment that starts or ends with
  // whitespace is the text BETWEEN two quoted values, not a value, and is skipped.
  const quoted = [...text.matchAll(/["“]([^"”]{2,}?)["”]/g)]
    .map((m) => m[1]!)
    .filter((q) => !/^\s|\s$/.test(q))
    .map((q) => q.replace(/[.,;:]+$/, ""));
  const capitalized = text.match(/\b[A-Z][a-zA-Z.&-]+(?:\s+[A-Z][a-zA-Z.&-]+)+\b/g) ?? [];
  for (const phrase of [...quoted, ...capitalized]) {
    const p = phrase.toLowerCase().trim();
    if (allowed.has(p)) continue;
    const words = p.split(/\s+/).filter((w) => w.length > 2);
    if (!hay.includes(p) && !words.every((w) => hay.includes(w))) unsupported.push(phrase);
  }
  return { grounded: unsupported.length === 0, unsupported };
}

function flatten(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return `${v.toISOString()} ${v.getUTCFullYear()}`;
  if (typeof v === "object")
    return Object.values(v as Record<string, unknown>)
      .map(flatten)
      .join(" ");
  const s = String(v);
  // also expose ISO dates' year/month/day so "2004" or "March 2004" can be grounded
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const month = new Date(`${iso[1]}-${iso[2]}-01T00:00:00Z`).toLocaleString("en-US", {
      month: "long",
      timeZone: "UTC",
    });
    return `${s} ${iso[1]} ${month} ${Number(iso[3])}`;
  }
  return s;
}
