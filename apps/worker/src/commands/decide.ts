import { constrainedClusters, constraintsWithFeedback, mapPool } from "@sg/core";
import type { CategoryInput, DecisionModel } from "@sg/ai";
import type { Sql } from "@sg/db";
import { identityFeedback, logger } from "@sg/db";
import { blockedPairs, personContexts } from "./sample";

/** Resolves identities: blocking -> per-pair decision -> union-find over "same" (ADR-004). */
export async function resolveIdentities(sql: Sql, model: DecisionModel, concurrency = 8) {
  const pairs = await blockedPairs(sql);
  const ctx = await personContexts(sql, [...new Set(pairs.flatMap((p) => [p.a.id, p.b.id]))]);
  let errors = 0;
  const results = await mapPool(pairs, concurrency, async (p) => {
    try {
      return await model.samePerson({
        a: { value: p.a.value, seen_in: ctx.get(p.a.id) ?? [] },
        b: { value: p.b.value, seen_in: ctx.get(p.b.id) ?? [] },
      });
    } catch (err) {
      errors++;
      logger.warn({ err: String(err), a: p.a.id, b: p.b.id }, "identity decision failed");
      return null;
    }
  });
  await sql`delete from identity_decisions where source = ${model.id}`;
  const rows = pairs.flatMap((p, i) => {
    const r = results[i];
    return r
      ? [
          {
            person_a: p.a.id,
            person_b: p.b.id,
            source: model.id,
            decision: r.decision,
            p_same: r.p_same,
            detail: sql.json(r.detail as never),
          },
        ]
      : [];
  });
  for (let i = 0; i < rows.length; i += 1000)
    await sql`insert into identity_decisions ${sql(rows.slice(i, i + 1000) as never[])}`;

  const persons = await sql<
    {
      id: string;
      display_name: string;
      file_count: number;
      is_generic: boolean;
      name_norm: string;
    }[]
  >`select id, display_name, file_count, is_generic, name_norm from persons`;
  // Human verdicts from the review queue (US-19) override the model for the pairs they cover.
  const idByNorm = new Map(persons.map((p) => [p.name_norm, Number(p.id)]));
  const human = (await identityFeedback(sql)).flatMap((f) => {
    const a = idByNorm.get(f.name_a);
    const b = idByNorm.get(f.name_b);
    return a && b ? [{ a, b, verdict: f.verdict }] : [];
  });
  const constraints = constraintsWithFeedback(
    rows.map((r) => ({
      a: r.person_a,
      b: r.person_b,
      decision: r.decision as "same" | "review" | "different",
      p_same: r.p_same,
    })),
    human,
  );
  const { groups: clusters, skipped } = constrainedClusters(
    persons.map((p) => Number(p.id)),
    constraints.mustLink,
    constraints.cannotLink,
  );
  const byId = new Map(persons.map((p) => [Number(p.id), p]));
  await sql`update persons set identity_id = null`;
  await sql`delete from identities`;
  let merged = 0;
  const groups = [...clusters.values()];
  const identityRows = groups.map((g) => {
    const members = g
      .map((id) => byId.get(id)!)
      .sort((a, b) => b.file_count - a.file_count || a.display_name.length - b.display_name.length);
    if (g.length > 1) merged++;
    return {
      members: g,
      display_name:
        members.find((m) => m.display_name.includes(" "))?.display_name ?? members[0]!.display_name,
      member_count: g.length,
      file_count: members.reduce((s, m) => s + m.file_count, 0),
    };
  });
  for (let i = 0; i < identityRows.length; i += 1000) {
    const chunk = identityRows.slice(i, i + 1000);
    const ids = await sql<
      { id: string }[]
    >`insert into identities ${sql(chunk.map(({ display_name, member_count, file_count }) => ({ display_name, member_count, file_count })) as never[])} returning id`;
    const assignments = chunk.flatMap((c, j) =>
      c.members.map((m) => ({ pid: m, iid: Number(ids[j]!.id) })),
    );
    await sql`update persons p set identity_id = v.iid::bigint from (select unnest(${assignments.map((a) => a.pid)}::bigint[]) as pid, unnest(${assignments.map((a) => a.iid)}::bigint[]) as iid) v where p.id = v.pid`;
  }
  const decisions: Record<string, number> = {};
  for (const r of rows) decisions[r.decision] = (decisions[r.decision] ?? 0) + 1;
  return {
    pairs: pairs.length,
    decided: rows.length,
    errors,
    identities: identityRows.length,
    merged_identities: merged,
    merges_blocked_by_cannot_link: skipped,
    human_verdicts_applied: constraints.applied,
    human_verdicts_overriding_model: constraints.overridden,
    ...Object.fromEntries(Object.entries(decisions).map(([k, v]) => [`decision_${k}`, v])),
  };
}

export function categoryInput(f: {
  file_type: string | null;
  title: string | null;
  subject: string | null;
  software: string | null;
  page_count: number | null;
  company: string | null;
}): CategoryInput {
  return {
    file_type: f.file_type,
    title: f.title,
    subject: f.subject,
    software: f.software,
    page_count: f.page_count,
    organization: f.company,
  };
}

/** Assigns a broad category to every parsed file (US-7). */
export async function categorizeFiles(sql: Sql, model: DecisionModel, concurrency = 16) {
  const files = await sql<
    {
      id: string;
      file_type: string | null;
      title: string | null;
      subject: string | null;
      software: string | null;
      page_count: number | null;
      company: string | null;
    }[]
  >`
    select id, file_type, title, subject, software, page_count, company from files where extract_ok order by id`;
  let errors = 0;
  const results = await mapPool(files, concurrency, async (f) => {
    try {
      return await model.categorize(categoryInput(f));
    } catch (err) {
      errors++;
      logger.warn({ err: String(err), file: f.id }, "categorize failed");
      return null;
    }
  });
  const ids: number[] = [];
  const cats: string[] = [];
  const confs: number[] = [];
  files.forEach((f, i) => {
    const r = results[i];
    if (!r) return;
    ids.push(Number(f.id));
    cats.push(r.category);
    confs.push(r.confidence);
  });
  await sql`update files f set category = v.c, category_confidence = v.p, category_source = ${model.id}
    from (select unnest(${ids}::bigint[]) as id, unnest(${cats}::text[]) as c, unnest(${confs}::real[]) as p) v where f.id = v.id`;
  const counts: Record<string, number> = {};
  for (const c of cats) counts[c] = (counts[c] ?? 0) + 1;
  return {
    files: files.length,
    categorized: ids.length,
    errors,
    ...Object.fromEntries(Object.entries(counts).map(([k, v]) => [`cat_${k}`, v])),
  };
}
