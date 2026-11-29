/** Performance: 2-hop neighbourhood and search latency (US-5: p95 < 500 ms), measured on the full local database. */
import { mulberry32, percentile, shuffle } from "@sg/core";
import { closeSql, getSql, neighborhood, searchFiles } from "@sg/db";
import { writeMarkdown, writeResult } from "./lib";

const sql = getSql();
const rand = mulberry32(7);
const pick = async (q: string, n: number) =>
  shuffle(
    (await sql.unsafe(q)).map((r) => Number((r as unknown as { id: number }).id)),
    rand,
  ).slice(0, n);
const nodes = [
  ...(await pick("select id from files where extract_ok", 100)).map((id) => ({ type: "file", id })),
  ...(await pick("select id from persons where not is_generic", 50)).map((id) => ({
    type: "person",
    id,
  })),
  ...(await pick("select id from software where not is_generic", 30)).map((id) => ({
    type: "software",
    id,
  })),
  ...(await pick("select id from devices", 20)).map((id) => ({ type: "device", id })),
];
for (const n of nodes.slice(0, 10)) await neighborhood(sql, n); // warm-up
const graphMs: number[] = [];
const sizes: number[] = [];
for (const n of nodes) {
  const t0 = performance.now();
  const g = await neighborhood(sql, n);
  graphMs.push(performance.now() - t0);
  sizes.push(g.nodes.length);
}
const queries = [
  "census",
  "water quality",
  "budget",
  "smith",
  "powerpoint",
  "epa",
  "report 2004",
  "nasa",
  "health",
  "map",
];
const searchMs: number[] = [];
for (let i = 0; i < 5; i++)
  for (const q of queries) {
    const t0 = performance.now();
    await searchFiles(sql, { q, limit: 50 });
    searchMs.push(performance.now() - t0);
  }
const r = (xs: number[]) => ({
  n: xs.length,
  p50: percentile(xs, 0.5),
  p95: percentile(xs, 0.95),
  max: Math.max(...xs),
});
const detail = {
  environment: "local PostgreSQL 16, 4 vCPU sandbox; times include query + result assembly",
  neighborhood_ms: r(graphMs),
  neighborhood_nodes: r(sizes),
  search_ms: r(searchMs),
};
writeResult("perf", detail, {
  "perf.neighborhood_p95_ms": detail.neighborhood_ms.p95,
  "perf.search_p95_ms": detail.search_ms.p95,
});
writeMarkdown(
  "perf",
  `# Performance\n\nNeighbourhood (n=${graphMs.length}): p50 ${detail.neighborhood_ms.p50.toFixed(0)} ms, p95 ${detail.neighborhood_ms.p95.toFixed(0)} ms; median ${detail.neighborhood_nodes.p50} nodes.\nSearch (n=${searchMs.length}): p50 ${detail.search_ms.p50.toFixed(0)} ms, p95 ${detail.search_ms.p95.toFixed(0)} ms.\n`,
);
console.log(JSON.stringify(detail));
await closeSql();
