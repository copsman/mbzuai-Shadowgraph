/**
 * One-off seeding of the hosted (Supabase) database from a local database built with `sg`.
 * The sandbox used for development had no direct Postgres egress, so rows are sent over HTTPS to a
 * TEMPORARY token-guarded RPC (public.sg_load_batch, see docs/deployment.md) that is dropped afterwards.
 * Usage: SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... LOAD_TOKEN=... tsx scripts/seed-hosted.ts
 */
import { getSql, closeSql } from "@sg/db";

const ALL = [
  "pipeline_runs",
  "files",
  "identities",
  "persons",
  "software",
  "devices",
  "edges",
  "identity_decisions",
  "flags",
];
// TABLES=a,b re-seeds only those tables (truncate them on the hosted side first).
const TABLES = process.env.TABLES ? process.env.TABLES.split(",") : ALL;
const url = process.env.SUPABASE_URL!;
const key = process.env.SUPABASE_PUBLISHABLE_KEY!;
const token = process.env.LOAD_TOKEN!;
const BATCH = Number(process.env.BATCH ?? 1000);

async function post(table: string, rows: unknown[]): Promise<number> {
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(`${url}/rest/v1/rpc/sg_load_batch`, {
      method: "POST",
      headers: { apikey: key, "content-type": "application/json" },
      body: JSON.stringify({ p_table: table, p_rows: rows, p_token: token }),
    });
    if (r.ok) return Number(await r.json());
    const text = await r.text();
    if (attempt >= 3 || r.status < 500)
      throw new Error(`${table}: HTTP ${r.status} ${text.slice(0, 300)}`);
    await new Promise((res) => setTimeout(res, 1000 * attempt));
  }
}

const sql = getSql();
for (const t of TABLES) {
  const [{ n }] = await sql.unsafe<{ n: number }[]>(`select count(*)::int as n from ${t}`);
  let sent = 0;
  for (let off = 0; off < n; off += BATCH) {
    const rows = await sql.unsafe(`select * from ${t} order by id limit ${BATCH} offset ${off}`);
    sent += await post(t, rows as unknown[]);
  }
  console.log(`${t}: ${sent}/${n}`);
}
await closeSql();
