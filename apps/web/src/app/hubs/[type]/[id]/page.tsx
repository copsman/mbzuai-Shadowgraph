import Link from "next/link";
import { notFound } from "next/navigation";
import { hubProfile } from "@sg/db";
import Graph from "@/components/Graph";
import { db, fmtDate } from "@/lib/server";

export const dynamic = "force-dynamic";

export default async function HubPage({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}) {
  const { type, id } = await params;
  if (type !== "software" && type !== "device") notFound();
  const d = await hubProfile(db(), type, Number(id));
  if (!d) notFound();
  const n = d.node as Record<string, unknown>;
  const title =
    type === "software" ? String(n.display_name) : `${String(n.make)} ${String(n.model)}`;
  return (
    <>
      <h1>
        {title} <span className="muted small">{type}</span>{" "}
        {n.is_generic ? <span className="tag generic">generic</span> : null}
      </h1>
      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>File</th>
              <th>Author</th>
              <th>Organization</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {d.files.slice(0, 200).map((f) => (
              <tr key={f.id}>
                <td>
                  <Link href={`/files/${f.id}`}>{f.title ?? f.file_name}</Link>
                </td>
                <td>{f.author ?? "—"}</td>
                <td>{f.company ?? "—"}</td>
                <td className="small">{fmtDate(f.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {d.files.length > 200 ? (
          <p className="muted small">Showing 200 of {d.files.length}.</p>
        ) : null}
      </div>
      <h2>Neighbourhood (2 hops)</h2>
      <Graph start={`${type}:${id}`} />
    </>
  );
}
