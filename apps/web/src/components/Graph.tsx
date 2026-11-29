"use client";

import { useEffect, useRef, useState } from "react";
import type { Core } from "cytoscape";

interface GNode {
  id: string;
  type: string;
  label: string;
  generic: boolean;
  ref: number;
}
interface GEdge {
  id: string;
  source: string;
  target: string;
  rule: string;
  generic: boolean;
  edge_id: number | null;
}
interface EdgeInfo {
  id: number;
  rule: string;
  source_label: string;
  target_label: string;
  generic: boolean;
  evidence: {
    fields: { file_id?: number; field: string; value: string }[];
    detail?: Record<string, unknown>;
  };
  explanation: string | null;
  explanation_source: string | null;
}

const COLORS: Record<string, string> = {
  file: "#2457c5",
  person: "#b3541e",
  software: "#6b46c1",
  device: "#11806a",
};
const RULE_LABEL: Record<string, string> = {
  authored_by: "author",
  last_modified_by: "last editor",
  created_with: "software",
  captured_with: "camera",
  duplicate_of: "duplicate",
  created_near: "created ≤10 min apart",
  same_person: "same person",
};

function hrefFor(n: GNode): string {
  if (n.type === "file") return `/files/${n.ref}`;
  if (n.type === "person") return `/people/person-${n.ref}`;
  return `/hubs/${n.type}/${n.ref}`;
}

/** Interactive 2-hop neighbourhood (US-5). Clicking an edge shows the metadata fields behind it (US-3). */
export default function Graph({ start }: { start: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const [generic, setGeneric] = useState(false);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [counts, setCounts] = useState({ nodes: 0, edges: 0 });
  const [edge, setEdge] = useState<EdgeInfo | null>(null);
  const [explaining, setExplaining] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setState("loading");
      const [cytoscape, res] = await Promise.all([
        import("cytoscape"),
        fetch(`/api/graph?node=${encodeURIComponent(start)}&generic=${generic ? 1 : 0}`),
      ]);
      if (!res.ok) return setState("error");
      const data = (await res.json()) as { nodes: GNode[]; edges: GEdge[] };
      if (cancelled || !ref.current) return;
      setCounts({ nodes: data.nodes.length, edges: data.edges.length });
      cyRef.current?.destroy();
      const cy = cytoscape.default({
        container: ref.current,
        elements: [
          ...data.nodes.map((n) => ({
            data: {
              ...n,
              color: COLORS[n.type] ?? "#999",
              isStart: n.id === start || (start.startsWith("identity") && n.type === "person"),
            },
          })),
          ...data.edges.map((e) => ({ data: { ...e, label: RULE_LABEL[e.rule] ?? e.rule } })),
        ],
        style: [
          {
            selector: "node",
            style: {
              "background-color": "data(color)",
              label: "data(label)",
              "font-size": 9,
              "text-wrap": "ellipsis",
              "text-max-width": "110px",
              width: 14,
              height: 14,
              color: "#333",
            },
          },
          {
            selector: "node[?isStart]",
            style: { width: 24, height: 24, "border-width": 3, "border-color": "#111" },
          },
          { selector: "node[?generic]", style: { opacity: 0.45 } },
          {
            selector: "edge",
            style: {
              width: 1.5,
              "line-color": "#b8bec6",
              "curve-style": "bezier",
              label: "data(label)",
              "font-size": 7,
              color: "#777",
              "text-rotation": "autorotate",
            },
          },
          {
            selector: "edge[rule = 'created_near'], edge[rule = 'duplicate_of']",
            style: { "line-color": "#d14d4d", width: 2.5 },
          },
          {
            selector: "edge[rule = 'same_person']",
            style: { "line-style": "dashed", "line-color": "#b3541e" },
          },
          { selector: "edge:selected", style: { "line-color": "#111", width: 3 } },
        ],
        layout: {
          name: "cose",
          animate: false,
          nodeRepulsion: () => 9000,
          idealEdgeLength: () => 70,
        } as never,
      });
      cy.on("tap", "node", (evt) => {
        const n = evt.target.data() as GNode;
        window.location.href = hrefFor(n);
      });
      cy.on("tap", "edge", async (evt) => {
        const e = evt.target.data() as GEdge;
        if (!e.edge_id) {
          setEdge({
            id: 0,
            rule: "same_person",
            source_label: cy.getElementById(e.source).data("label"),
            target_label: cy.getElementById(e.target).data("label"),
            generic: false,
            evidence: {
              fields: [],
              detail: {
                note: "Name variants merged by identity resolution (see the profile page for the model decision).",
              },
            },
            explanation: null,
            explanation_source: null,
          });
          return;
        }
        const r = await fetch(`/api/edges/${e.edge_id}`);
        if (r.ok) setEdge((await r.json()) as EdgeInfo);
      });
      cyRef.current = cy;
      setState("ready");
    })().catch(() => setState("error"));
    return () => {
      cancelled = true;
    };
  }, [start, generic]);

  async function explain() {
    if (!edge) return;
    setExplaining(true);
    const r = await fetch(`/api/edges/${edge.id}?explain=1`);
    if (r.ok) setEdge((await r.json()) as EdgeInfo);
    setExplaining(false);
  }

  return (
    <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)" }}>
      <div>
        <div className="legend small" style={{ marginBottom: 6 }}>
          {Object.entries(COLORS).map(([k, c]) => (
            <span key={k}>
              <i style={{ background: c }} />
              {k}
            </span>
          ))}
          <label style={{ marginLeft: 12 }}>
            <input
              type="checkbox"
              checked={generic}
              onChange={(e) => setGeneric(e.target.checked)}
            />{" "}
            show generic values
          </label>
          <span className="muted">
            {" "}
            · {counts.nodes} nodes, {counts.edges} links{" "}
            {state === "loading" ? "· loading…" : state === "error" ? "· failed to load" : ""}
          </span>
        </div>
        <div ref={ref} className="graph" data-testid="graph" />
      </div>
      <div className="panel" data-testid="edge-panel">
        <h2 style={{ marginTop: 0 }}>Why are these connected?</h2>
        {!edge ? (
          <p className="muted small">
            Click a link in the graph to see the metadata fields that created it. Click a node to
            open it.
          </p>
        ) : (
          <>
            <p>
              <b>{edge.source_label}</b> → <b>{edge.target_label}</b>
              <br />
              <span className="tag">{RULE_LABEL[edge.rule] ?? edge.rule}</span>
              {edge.generic ? <span className="tag generic">generic value</span> : null}
            </p>
            <table>
              <thead>
                <tr>
                  <th>Field</th>
                  <th>Value</th>
                  <th>File</th>
                </tr>
              </thead>
              <tbody>
                {edge.evidence.fields.map((f, i) => (
                  <tr key={i}>
                    <td>{f.field}</td>
                    <td>{f.value}</td>
                    <td>{f.file_id ? <a href={`/files/${f.file_id}`}>#{f.file_id}</a> : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {edge.evidence.detail ? (
              <p className="small muted">
                {Object.entries(edge.evidence.detail)
                  .map(([k, v]) => `${k}: ${String(v)}`)
                  .join(" · ")}
              </p>
            ) : null}
            {edge.id ? (
              edge.explanation ? (
                <p data-testid="explanation">
                  {edge.explanation}{" "}
                  <span className="muted small">({edge.explanation_source})</span>
                </p>
              ) : (
                <button className="secondary" onClick={explain} disabled={explaining}>
                  {explaining ? "Explaining…" : "Explain in plain English"}
                </button>
              )
            ) : null}
            <p className="note" style={{ marginTop: 10 }}>
              A lead to verify, not a conclusion.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
