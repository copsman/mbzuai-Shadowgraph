/**
 * A FRESH name-pair sample for a post-hoc confirmation of identity v2 (docs/evaluation.md, "Identity v2 on a
 * fresh sample"). v2 was designed after v1's errors on the original test sample, so its result there is
 * optimistic. These 100 blocked pairs are disjoint from the test sample (name_pairs.json) and the development
 * sample (name_pairs_dev.json), stratified by Jaro-Winkler band like both, with a new seed. The sample is
 * committed before any label or model prediction exists; it is scored once.
 */
import { writeFileSync } from "node:fs";
import { jaroWinkler, stratifiedSample } from "@sg/core";
import { closeSql, getSql } from "@sg/db";
import { blockedPairs, personContexts } from "../../apps/worker/src/commands/sample";
import { readJson } from "./lib";

const SEED = 20261204;
const key = (a: number, b: number) => `${Math.min(a, b)}|${Math.max(a, b)}`;
const sql = getSql();
const used = new Set(
  ["name_pairs", "name_pairs_dev"].flatMap((f) =>
    readJson<{ person_a: number; person_b: number }[]>(`eval/data/samples/${f}.json`).map((p) =>
      key(p.person_a, p.person_b),
    ),
  ),
);
const pairs = (await blockedPairs(sql)).filter((p) => !used.has(key(p.a.id, p.b.id)));
const band = (x: number) => (x >= 0.9 ? "jw>=0.90" : x >= 0.8 ? "jw0.80-0.90" : "jw<0.80");
const picked = stratifiedSample(
  pairs.map((p) => ({ ...p, jw: jaroWinkler(p.a.name.norm, p.b.name.norm) })),
  (p) => band(p.jw),
  100,
  SEED,
  25,
);
const ctx = await personContexts(
  sql,
  picked.flatMap((p) => [p.a.id, p.b.id]),
);
writeFileSync(
  "eval/data/samples/name_pairs_confirm.json",
  JSON.stringify(
    picked.map((p, i) => ({
      item_id: `NC${String(i + 1).padStart(3, "0")}`,
      person_a: p.a.id,
      person_b: p.b.id,
      stratum: band(p.jw),
      a: { value: p.a.value, seen_in: ctx.get(p.a.id) ?? [] },
      b: { value: p.b.value, seen_in: ctx.get(p.b.id) ?? [] },
    })),
    null,
    2,
  ) + "\n",
);
console.log(
  `name_pairs_confirm.json: ${picked.length} pairs from ${pairs.length} unused blocked pairs (seed ${SEED})`,
);
await closeSql();
