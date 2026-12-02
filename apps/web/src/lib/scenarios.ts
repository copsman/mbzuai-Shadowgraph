import "server-only";
import { leakTimeline, rankAuthors, traceLeak, type LeakInput } from "@sg/core";
import { summarizeCase } from "@sg/ai";
import {
  authorCandidates,
  authorTarget,
  leakCandidates,
  leakInputFromFile,
  peopleOnFiles,
} from "@sg/db";
import { z } from "zod";
import { ai } from "./ai";
import { db } from "./server";

const text = z.string().trim().max(300).nullish();
export const LeakInputSchema = z.object({
  sha256: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/)
    .nullish(),
  title: text,
  author: text,
  last_modified_by: text,
  company: text,
  software: text,
  created_at: z.string().max(40).nullish(),
  camera: text,
  file_name: text,
});
export const ScenarioRequest = z
  .object({ file_id: z.number().int().positive().optional(), input: LeakInputSchema.optional() })
  .refine((b) => b.file_id || b.input, "a file or metadata is required");

const llm = () => (process.env.OPENAI_API_KEY ? ai().llm : null);
const clean = (o: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""),
  );

/** Leaked-document trace: metadata (picked file and/or operator-edited fields) → sources, suspects, timeline, summary. */
export async function runLeakTrace(req: z.infer<typeof ScenarioRequest>) {
  const base = req.file_id ? await leakInputFromFile(db(), req.file_id) : null;
  if (req.file_id && !base) return null;
  const input: LeakInput & { file_name?: string | null } = {
    ...(base ?? {}),
    ...clean(req.input ?? {}),
  };
  const candidates = await leakCandidates(db(), input, { excludeId: req.file_id });
  const people = await peopleOnFiles(
    db(),
    candidates.map((c) => c.id),
  );
  const r = traceLeak(input, candidates, people);
  const subject = input.title || input.file_name || "the leaked file";
  const facts = {
    scenario: "leak" as const,
    subject,
    leads: r.sources.slice(0, 5).map((s) => ({
      label: s.item.title || s.item.file_name,
      score: s.score,
      evidence: s.evidence.map((e) => e.text),
    })),
    related: r.suspects.slice(0, 5).map((s) => ({
      label: s.item.name,
      score: s.score,
      evidence: s.evidence.map((e) => e.text),
    })),
  };
  const summary = await summarizeCase(facts, llm()).catch(() => summarizeCase(facts, null));
  return {
    input,
    candidates: candidates.length,
    sources: r.sources.slice(0, 15),
    suspects: r.suspects.slice(0, 10),
    timeline: leakTimeline(r.sources),
    summary,
    graph: [
      ...(req.file_id ? [`file:${req.file_id}`] : []),
      ...r.sources.slice(0, 6).map((s) => `file:${s.item.id}`),
      ...r.suspects.slice(0, 4).map((s) => `identity:${s.item.identity_id}`),
    ],
  };
}

/** Who wrote this: target file (picked and/or edited fields) → ranked people with evidence. */
export async function runAuthor(req: z.infer<typeof ScenarioRequest>) {
  const base = req.file_id ? await authorTarget(db(), req.file_id) : null;
  if (req.file_id && !base) return null;
  const target = { ...(base ?? {}), ...clean(req.input ?? {}) } as {
    id?: number;
    title?: string | null;
    company?: string | null;
    software?: string | null;
    created_at?: string | null;
    file_name?: string;
    author?: string | null;
  };
  const files = await authorCandidates(db(), target);
  const leads = rankAuthors(target, files, 10);
  const subject = target.title || target.file_name || "the document";
  const summary = await summarizeCase(
    {
      scenario: "author",
      subject,
      leads: leads.slice(0, 5).map((l) => ({
        label: l.item.name,
        score: l.score,
        evidence: l.evidence.map((e) => e.text),
      })),
    },
    llm(),
  ).catch(() => ({ summary: "", source: "template", grounded: true, unsupported: [] }));
  return {
    target,
    recorded_author: target.author ?? null,
    candidates: files.length,
    leads,
    summary,
    graph: [
      ...(req.file_id ? [`file:${req.file_id}`] : []),
      ...leads.slice(0, 5).map((l) => `identity:${l.item.identity_id}`),
    ],
  };
}
