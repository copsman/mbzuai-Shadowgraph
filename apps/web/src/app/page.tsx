import Link from "next/link";
import { CATEGORIES } from "@sg/core";
import { collectionStats, logSearch, searchFiles } from "@sg/db";
import { db, fmtDate, requestContext } from "@/lib/server";

export const dynamic = "force-dynamic";

type SP = Promise<Record<string, string | undefined>>;

export default async function SearchPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const { user, log } = await requestContext();
  const page = Math.max(1, Number(sp.page ?? 1) || 1);
  const params = {
    q: sp.q,
    category: sp.category || undefined,
    fileType: sp.type || undefined,
    hasAuthor: sp.author === "1",
    limit: 50,
    offset: (page - 1) * 50,
  };
  const t0 = Date.now();
  const [stats, result] = await Promise.all([collectionStats(db()), searchFiles(db(), params)]);
  const latency = Date.now() - t0;
  if (sp.q || sp.category || sp.type) {
    logSearch(db(), {
      user_ref: user,
      query: sp.q ?? "",
      filters: { category: params.category, type: params.fileType, author: params.hasAuthor },
      result_count: result.total,
      latency_ms: latency,
    }).catch((err) => log.warn({ err }, "search log failed"));
  }
  const qs = (p: number) =>
    new URLSearchParams({
      ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v) as [string, string][]),
      page: String(p),
    }).toString();
  return (
    <>
      <h1>Search the collection</h1>
      <div className="stats">
        <div className="stat">
          <b>{stats.parsed.toLocaleString()}</b>
          <span>files parsed of {stats.files.toLocaleString()}</span>
        </div>
        <div className="stat">
          <b>{stats.identities.toLocaleString()}</b>
          <span>identities ({stats.persons.toLocaleString()} name values)</span>
        </div>
        <div className="stat">
          <b>{stats.software.toLocaleString()}</b>
          <span>software products</span>
        </div>
        <div className="stat">
          <b>{stats.devices}</b>
          <span>cameras</span>
        </div>
        <div className="stat">
          <b>{stats.edges.toLocaleString()}</b>
          <span>explained links</span>
        </div>
        <div className="stat">
          <b>{stats.flags}</b>
          <span>consistency flags</span>
        </div>
      </div>
      <form className="search panel" method="get">
        <input
          className="wide"
          type="text"
          name="q"
          placeholder="Title, author, organization, software, file name…"
          defaultValue={sp.q ?? ""}
          aria-label="search"
        />
        <select name="category" defaultValue={sp.category ?? ""} aria-label="category">
          <option value="">Any category</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select name="type" defaultValue={sp.type ?? ""} aria-label="file type">
          <option value="">Any type</option>
          {stats.types.map((t) => (
            <option key={t.file_type} value={t.file_type}>
              {t.file_type} ({t.n})
            </option>
          ))}
        </select>
        <label className="small">
          <input type="checkbox" name="author" value="1" defaultChecked={sp.author === "1"} /> has
          author
        </label>
        <button type="submit">Search</button>
      </form>
      <p className="muted small">
        {result.total.toLocaleString()} files · {latency} ms · links are leads to verify, not
        conclusions.
      </p>
      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>File</th>
              <th>Title</th>
              <th>Author</th>
              <th>Organization</th>
              <th>Software</th>
              <th>Created</th>
              <th>Category</th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((f) => (
              <tr key={f.id}>
                <td>
                  <Link href={`/files/${f.id}`}>{f.file_name}</Link>
                  <div className="muted small">{f.file_type}</div>
                </td>
                <td>{f.title ?? <span className="muted">—</span>}</td>
                <td>
                  {f.author ? (
                    f.author_identity_id ? (
                      <Link href={`/people/${f.author_identity_id}`}>{f.author}</Link>
                    ) : (
                      f.author
                    )
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td>{f.company ?? <span className="muted">—</span>}</td>
                <td className="small">{f.software ?? "—"}</td>
                <td className="small">{fmtDate(f.created_at)}</td>
                <td>{f.category ? <span className="tag">{f.category}</span> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pager">
          {page > 1 ? <Link href={`/?${qs(page - 1)}`}>← Previous</Link> : null}
          <span className="muted small">
            Page {page} of {Math.max(1, Math.ceil(result.total / 50))}
          </span>
          {page * 50 < result.total ? <Link href={`/?${qs(page + 1)}`}>Next →</Link> : null}
        </div>
      </div>
    </>
  );
}
