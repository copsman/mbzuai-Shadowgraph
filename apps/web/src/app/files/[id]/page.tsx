import Link from "next/link";
import { notFound } from "next/navigation";
import { fileDetail } from "@sg/db";
import Graph from "@/components/Graph";
import { db, fmtDate } from "@/lib/server";

export const dynamic = "force-dynamic";

const FIELDS: [string, string][] = [
  ["file_type", "Type"],
  ["title", "Title"],
  ["subject", "Subject"],
  ["author", "Author"],
  ["last_modified_by", "Last modified by"],
  ["company", "Organization"],
  ["software", "Software (normalized)"],
  ["creator_tool", "Creator tool"],
  ["producer", "Producer"],
  ["camera_make", "Camera make"],
  ["camera_model", "Camera model"],
  ["page_count", "Pages"],
  ["revision", "Revision"],
  ["created_at", "Created (embedded)"],
  ["modified_at", "Modified (embedded)"],
  ["size_bytes", "Size (bytes)"],
  ["sha256", "SHA-256"],
  ["category", "Category"],
  ["source_path", "Source"],
];

export default async function FilePage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const d = await fileDetail(db(), id);
  if (!d) notFound();
  const f = d.file as Record<string, unknown>;
  const personHref = (pid: number) => `/people/person-${pid}`;
  return (
    <>
      <h1>
        {String(f.file_name)} {f.title ? <span className="muted">— {String(f.title)}</span> : null}
      </h1>
      {d.flags.length ? (
        <p>
          {d.flags.map((fl) => (
            <span key={String(fl.rule)} className="tag flag" title={JSON.stringify(fl.detail)}>
              ⚑ {String(fl.rule).replace(/_/g, " ")}
            </span>
          ))}
        </p>
      ) : null}
      <div className="grid2">
        <div className="panel">
          <h2 style={{ marginTop: 0 }}>Metadata</h2>
          <dl className="kv">
            {FIELDS.filter(([k]) => f[k] !== null && f[k] !== undefined).map(([k, label]) => (
              <div key={k} style={{ display: "contents" }}>
                <dt>{label}</dt>
                <dd>
                  {k.endsWith("_at")
                    ? fmtDate(f[k])
                    : k === "category"
                      ? `${String(f[k])} (${f.category_source}, p=${Number(f.category_confidence ?? 0).toFixed(2)})`
                      : String(f[k])}
                </dd>
              </div>
            ))}
          </dl>
          {!f.extract_ok ? (
            <p className="note">Extraction failed: {String(f.extract_error)}</p>
          ) : null}
        </div>
        <div className="panel">
          {d.session.length ? (
            <div data-testid="session" style={{ marginBottom: 12 }}>
              <h2 style={{ marginTop: 0 }}>Same work session ({d.session.length + 1} files)</h2>
              <p className="small muted">
                Files created within 10 minutes of each other, in a chain, with the same device or
                software.
              </p>
              <p className="small">
                {d.session.map((x) => (
                  <span key={x.id}>
                    <Link href={`/files/${x.id}`}>{x.file_name}</Link>{" "}
                    <span className="muted">({fmtDate(x.created_at)})</span>
                    {"  "}
                  </span>
                ))}
              </p>
            </div>
          ) : null}
          <h2 style={{ marginTop: 0 }}>Connections</h2>
          <table>
            <thead>
              <tr>
                <th>Link</th>
                <th>To</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {d.connections.map((c) => {
                const ev = c.evidence as { fields: { field: string; value: string }[] };
                const href =
                  c.other_type === "file"
                    ? `/files/${c.other_id}`
                    : c.other_type === "person"
                      ? personHref(c.other_id)
                      : `/hubs/${c.other_type}/${c.other_id}`;
                return (
                  <tr key={c.id}>
                    <td>
                      <span className="tag">{c.rule.replace(/_/g, " ")}</span>
                      {c.generic ? <span className="tag generic">generic</span> : null}
                    </td>
                    <td>
                      <Link href={href}>{c.label}</Link>
                    </td>
                    <td className="small">
                      {ev.fields.map((x) => `${x.field}=${x.value}`).join("; ")}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <h2>Neighbourhood (2 hops)</h2>
      <Graph start={`file:${id}`} />
    </>
  );
}
