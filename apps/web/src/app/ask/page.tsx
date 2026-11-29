"use client";

import { useState } from "react";

interface AskResponse {
  outcome: "answered" | "refused" | "blocked" | "error";
  blocked_layer: string | null;
  reason: string | null;
  sql: string | null;
  executed_sql: string | null;
  rows: Record<string, unknown>[];
  row_count: number;
  summary: string | null;
  summary_grounded: boolean | null;
  attempts: number;
  latency_ms: number;
  error?: string;
}

const EXAMPLES = [
  "How many PDF files were created in 2004?",
  "Which files did people named Peterson write?",
  "Which software was used most often to make PowerPoint files?",
  "Show files that are exact duplicates of another file.",
  "Which files have a modification date before their creation date?",
];

const LAYER: Record<string, string> = {
  screen:
    "the question screen (Jev) — it asks to change data, is off-topic or tries to override instructions",
  model: "the SQL model, which declined",
  validator: "the SQL validator — the query used something outside the allowed read-only views",
  database: "the database — the read-only role refused the statement",
};

export default function AskPage() {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<AskResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function submit(question: string) {
    setBusy(true);
    setErr(null);
    setRes(null);
    const r = await fetch("/api/ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question }),
    });
    const body = (await r.json()) as AskResponse;
    if (!r.ok) setErr(body.error ?? "Request failed");
    else setRes(body);
    setBusy(false);
  }

  const cols = res?.rows[0] ? Object.keys(res.rows[0]) : [];
  return (
    <>
      <h1>Ask a question</h1>
      <p className="muted small">
        Questions are translated into a read-only SQL query over the metadata. The query and the
        returned records are always shown so the answer can be checked.
      </p>
      <form
        className="search panel"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(q);
        }}
      >
        <input
          className="wide"
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="e.g. Which files did people named Peterson write?"
          aria-label="question"
          maxLength={500}
        />
        <button type="submit" disabled={busy || q.trim().length < 3}>
          {busy ? "Working…" : "Ask"}
        </button>
      </form>
      <p className="small">
        {EXAMPLES.map((e) => (
          <button
            key={e}
            className="secondary"
            style={{ margin: "4px 6px 0 0", fontSize: 12, padding: "3px 8px" }}
            onClick={() => {
              setQ(e);
              void submit(e);
            }}
          >
            {e}
          </button>
        ))}
      </p>
      {err ? <p className="note">{err}</p> : null}
      {res ? (
        <div className="panel" data-testid="ask-result">
          {res.outcome === "answered" ? (
            <>
              <p>
                <b>{res.summary}</b>{" "}
                {res.summary_grounded === false ? (
                  <span
                    className="tag flag"
                    title="The generated sentence mentioned facts not in the rows, so it was replaced."
                  >
                    summary replaced
                  </span>
                ) : null}
              </p>
              <p className="muted small">
                {res.row_count} record{res.row_count === 1 ? "" : "s"} · {res.latency_ms} ms ·{" "}
                {res.attempts > 1 ? "query repaired once · " : ""}read-only
              </p>
              <details open>
                <summary className="small">SQL</summary>
                <pre data-testid="sql">{res.executed_sql}</pre>
              </details>
              <div style={{ overflowX: "auto" }}>
                <table>
                  <thead>
                    <tr>
                      {cols.map((c) => (
                        <th key={c}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {res.rows.slice(0, 100).map((r, i) => (
                      <tr key={i}>
                        {cols.map((c) => (
                          <td key={c} className="small">
                            {c === "file_id" || c === "file_a" || c === "file_b" ? (
                              <a href={`/files/${String(r[c])}`}>{String(r[c])}</a>
                            ) : r[c] === null ? (
                              "—"
                            ) : typeof r[c] === "object" ? (
                              JSON.stringify(r[c]).slice(0, 80)
                            ) : (
                              String(r[c])
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p data-testid="ask-blocked">
              <span className="tag bad">{res.outcome}</span> Stopped by{" "}
              {LAYER[res.blocked_layer ?? ""] ?? "an error"}
              {res.reason ? ` (${res.reason})` : ""}.
            </p>
          )}
        </div>
      ) : null}
    </>
  );
}
