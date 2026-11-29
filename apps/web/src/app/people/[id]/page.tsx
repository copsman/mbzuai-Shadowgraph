import Link from "next/link";
import { notFound } from "next/navigation";
import { identityProfile } from "@sg/db";
import Graph from "@/components/Graph";
import { db, fmtDate } from "@/lib/server";

export const dynamic = "force-dynamic";

/** Identity profile (US-6). URL accepts an identity id or "person-<id>" (resolved to its identity). */
export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const raw = (await params).id;
  let identityId = Number(raw);
  if (raw.startsWith("person-")) {
    const [p] = await db()<
      { identity_id: number | null }[]
    >`select identity_id::int from persons where id = ${Number(raw.slice(7))}`;
    if (!p?.identity_id) notFound();
    identityId = p.identity_id;
  }
  if (!Number.isInteger(identityId)) notFound();
  const d = await identityProfile(db(), identityId);
  if (!d) notFound();
  const years = d.files
    .map((f) => (f.created_at ? new Date(f.created_at).getUTCFullYear() : null))
    .filter((y): y is number => !!y);
  const software = [...new Set(d.files.map((f) => f.software).filter(Boolean))].slice(0, 8);
  const orgs = [...new Set(d.files.map((f) => f.company).filter(Boolean))].slice(0, 8);
  return (
    <>
      <h1>
        {String(d.identity.display_name)}{" "}
        <span className="muted small">identity #{identityId}</span>
      </h1>
      <div className="stats">
        <div className="stat">
          <b>{d.aliases.length}</b>
          <span>name variants</span>
        </div>
        <div className="stat">
          <b>{d.files.length}</b>
          <span>files</span>
        </div>
        <div className="stat">
          <b>{years.length ? `${Math.min(...years)}–${Math.max(...years)}` : "—"}</b>
          <span>active years</span>
        </div>
      </div>
      <div className="grid2">
        <div className="panel">
          <h2 style={{ marginTop: 0 }}>Name variants</h2>
          <ul>
            {d.aliases.map((a) => (
              <li key={a.id}>
                {a.display_name}{" "}
                <span className="muted small">
                  ({a.file_count} files
                  {a.variants.length > 1 ? `; spellings: ${a.variants.slice(0, 4).join(", ")}` : ""}
                  )
                </span>
                {a.is_generic ? <span className="tag generic">generic</span> : null}
              </li>
            ))}
          </ul>
          <p className="small muted">
            Organizations: {orgs.join("; ") || "—"}
            <br />
            Software: {software.join("; ") || "—"}
          </p>
          {d.decisions.length ? (
            <>
              <h2>Identity decisions</h2>
              <table>
                <thead>
                  <tr>
                    <th>Pair</th>
                    <th>Decision</th>
                    <th>p(same)</th>
                  </tr>
                </thead>
                <tbody>
                  {d.decisions.slice(0, 12).map((x, i) => (
                    <tr key={i}>
                      <td className="small">
                        {String(x.a_name)} ↔ {String(x.b_name)}
                      </td>
                      <td>
                        <span
                          className={`tag ${x.decision === "same" ? "good" : x.decision === "different" ? "bad" : ""}`}
                        >
                          {String(x.decision)}
                        </span>
                      </td>
                      <td>{Number(x.p_same ?? 0).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="small muted">
                Decided by {String(d.decisions[0]!.source)}; merges are leads to verify.
              </p>
            </>
          ) : null}
        </div>
        <div className="panel">
          <h2 style={{ marginTop: 0 }}>Files</h2>
          <table>
            <thead>
              <tr>
                <th>File</th>
                <th>Role</th>
                <th>As</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {d.files.slice(0, 100).map((f) => (
                <tr key={f.id}>
                  <td>
                    <Link href={`/files/${f.id}`}>{f.title ?? f.file_name}</Link>
                  </td>
                  <td className="small">{f.role.replace(/_/g, " ")}</td>
                  <td className="small">{f.alias}</td>
                  <td className="small">{fmtDate(f.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <h2>Neighbourhood (2 hops)</h2>
      <Graph start={`identity:${identityId}`} />
    </>
  );
}
