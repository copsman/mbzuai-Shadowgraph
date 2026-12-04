import {
  TypeSafeClient,
  type ContentValue,
  type Questions,
  type SystemOneRequest,
} from "@typesafe-ai/sdk";
import type { z } from "zod";
import { CATEGORIES, initialsConflict, nameFacts, normalizeName, type Category } from "@sg/core";
import { ReplayCache, type CacheMode } from "../cache";
import type { CallLog } from "../callLog";
import { withRetry } from "../callLog";
import { parseModelOutput } from "../output";
import type {
  CategoryInput,
  CategoryResult,
  DecisionModel,
  SamePersonInput,
  SamePersonResult,
} from "../types";
import {
  COLLECTION_NOTE,
  JEV_PROMPT_VERSION,
  categoryQuestions,
  leadQuestions,
  nlScreenQuestions,
  samePersonQuestions,
  samePersonQuestionsV2,
} from "./questions";
import {
  categoryAnswers,
  leadAnswers,
  nlScreenAnswers,
  samePersonAnswers,
  samePersonAnswersV2,
} from "./answers";

export interface JevOptions {
  apiKey?: string;
  model: string;
  cacheMode: CacheMode;
  cacheDir: string | null;
  log: CallLog;
}

/** The state Jev judges: a JSON object (or text) that the SDK sends as is. */
export type JevState = SystemOneRequest["state"];
/** Any JSON value that can be part of a Jev state. */
export type JevContent = ContentValue;

/**
 * Truth table for identity (decision in code, judgments from Jev). Thresholds are the TypeSafe
 * skill's recommended starting points (>=0.7 yes, <0.3 no), not values fitted to our labels.
 */
export function decideIdentity(a: {
  pSame: number;
  scorePos: number;
  sameFamily: number;
  givenOk: number;
}): "same" | "review" | "different" {
  if (a.givenOk < 0.3 || a.pSame < 0.3) return "different";
  if (a.pSame >= 0.7 && a.sameFamily >= 0.5 && a.givenOk >= 0.5) return "same";
  return "review";
}

/**
 * Identity v2 truth table. Code decides initial conflicts; Jev's companion Noul screens out non-people;
 * the remaining rows are the v1 table.
 */
export function decideIdentityV2(a: {
  codeConflict: boolean;
  bothPeople: number;
  pSame: number;
  scorePos: number;
  sameFamily: number;
  givenOk: number;
}): "same" | "review" | "different" {
  if (a.codeConflict) return "different";
  if (a.bothPeople < 0.3) return "different";
  const v1 = decideIdentity(a);
  return v1 === "same" && a.bothPeople < 0.7 ? "review" : v1;
}

/** Companion-Noul rule for categories (TypeSafe skill): "other" when no option fits. */
export function decideCategory(kind: string, anyFits: number): Category {
  if (anyFits < 0.3) return "other";
  return (CATEGORIES as readonly string[]).includes(kind) ? (kind as Category) : "other";
}

export class JevModel implements DecisionModel {
  readonly id: string;
  private client: TypeSafeClient | null;
  private caches = new Map<string, ReplayCache>();

  constructor(private readonly opts: JevOptions) {
    this.id = opts.model;
    this.client = opts.apiKey
      ? new TypeSafeClient({ apiKey: opts.apiKey, defaultModel: opts.model, timeout: 30_000 })
      : null;
  }

  private cache(task: string): ReplayCache {
    if (!this.caches.has(task))
      this.caches.set(
        task,
        new ReplayCache(`jev-${task}`, this.opts.cacheMode, this.opts.cacheDir),
      );
    return this.caches.get(task)!;
  }

  /**
   * One System One request; failures surface as errors, never as a silent "no". The answers are validated
   * against `answers` (a live answer before it is recorded, a cached one before it is used); a malformed
   * answer throws ModelOutputError.
   */
  async ask<S extends z.ZodType>(
    task: keyof typeof JEV_PROMPT_VERSION,
    state: JevState,
    questions: Questions,
    answers: S,
  ): Promise<z.output<S>> {
    const version = JEV_PROMPT_VERSION[task];
    const t0 = Date.now();
    const parts = { provider: "typesafe", model: this.opts.model, version, state, questions };
    try {
      const { value, hit } = await this.cache(task).getOrCall(parts, async () => {
        if (!this.client) throw new Error("JEV_API_KEY is not set and the response is not cached");
        const res = await withRetry(() =>
          this.client!.systemOne({ model: this.opts.model, state, questions }),
        );
        parseModelOutput(answers, res.answers, "typesafe", task);
        return { answers: res.answers, usage: res.usage, model: res.model };
      });
      const parsed = parseModelOutput(answers, value.answers, "typesafe", task);
      await this.opts.log.log({
        provider: "typesafe",
        model: this.opts.model,
        task,
        prompt_version: version,
        cache_hit: hit,
        latency_ms: Date.now() - t0,
        input_tokens: hit ? undefined : (value.usage?.input_tokens ?? undefined),
        output_tokens: hit ? undefined : (value.usage?.output_tokens ?? undefined),
      });
      return parsed;
    } catch (err) {
      await this.opts.log.log({
        provider: "typesafe",
        model: this.opts.model,
        task,
        prompt_version: version,
        cache_hit: false,
        latency_ms: Date.now() - t0,
        error: String((err as Error).message),
      });
      throw err;
    }
  }

  async samePerson(input: SamePersonInput): Promise<SamePersonResult> {
    const state = { note: COLLECTION_NOTE, name_a: input.a, name_b: input.b };
    const ans = await this.ask("same_person", state, samePersonQuestions, samePersonAnswers);
    const probs = ans.relation.probabilities;
    const judgments = {
      pSame: probs["2"] ?? 0,
      scorePos: ans.relation.score,
      sameFamily: ans.same_family_name.noul,
      givenOk: ans.given_names_compatible.noul,
    };
    return {
      decision: decideIdentity(judgments),
      p_same: judgments.pSame,
      source: this.id,
      detail: { ...judgments, relation_probs: probs },
    };
  }

  /** Identity v2 (developed on the held-out development sample; see docs/evaluation.md). */
  async samePersonV2(input: SamePersonInput): Promise<SamePersonResult> {
    const na = normalizeName(input.a.value);
    const nb = normalizeName(input.b.value);
    const fa = na ? nameFacts(na, nb?.surname ?? null) : null;
    const fb = nb ? nameFacts(nb, na?.surname ?? fa?.family_name ?? null) : null;
    const fa2 = na && fb && na.tokens.length === 1 ? nameFacts(na, fb.family_name) : fa;
    const codeConflict = !!(fa2 && fb && initialsConflict(fa2, fb));
    const parsed = (f: typeof fa) =>
      f
        ? {
            given_names: f.given_names,
            initials: f.initials,
            family_name: f.family_name,
            is_login_or_email: f.is_login,
          }
        : null;
    const state = {
      note: COLLECTION_NOTE,
      name_a: { ...input.a, parsed: parsed(fa2) },
      name_b: { ...input.b, parsed: parsed(fb) },
    };
    const ans = await this.ask("same_person_v2", state, samePersonQuestionsV2, samePersonAnswersV2);
    const probs = ans.relation.probabilities;
    const j = {
      codeConflict,
      bothPeople: ans.both_people.noul,
      pSame: probs["2"] ?? 0,
      scorePos: ans.relation.score,
      sameFamily: ans.same_family_name.noul,
      givenOk: ans.given_names_compatible.noul,
    };
    return {
      decision: decideIdentityV2(j),
      p_same: codeConflict ? 0 : j.pSame * Math.min(1, j.bothPeople / 0.7),
      source: `${this.id}+v2`,
      detail: { ...j, relation_probs: probs },
    };
  }

  async categorize(input: CategoryInput): Promise<CategoryResult> {
    const ans = await this.ask("category", { file: input }, categoryQuestions, categoryAnswers);
    const kind = ans.kind;
    const anyFits = ans.any_fits.noul;
    const category = decideCategory(kind.choice, anyFits);
    const probabilities: Partial<Record<Category, number>> = {};
    for (const [k, v] of Object.entries(kind.probabilities))
      probabilities[k as Category] = v * anyFits;
    probabilities.other = 1 - anyFits;
    return {
      category,
      confidence: probabilities[category] ?? 0,
      probabilities,
      source: this.id,
      detail: { choice: kind.choice, any_fits: anyFits },
    };
  }

  /** How strongly a candidate's metadata facts relate to a case question (0..1, expected score position). */
  async leadRelevance(
    question: string,
    candidate: JevContent,
  ): Promise<{ p: number; probabilities: Record<string, number> }> {
    const ans = await this.ask(
      "lead",
      { note: COLLECTION_NOTE, case: { question }, candidate },
      leadQuestions,
      leadAnswers,
    );
    return { p: ans.relevance.score, probabilities: ans.relevance.probabilities };
  }

  /** Layer (a) of the NL-to-SQL pipeline: screens a question before any SQL is generated. */
  async screenQuestion(
    question: string,
  ): Promise<{ allow: boolean; reason: string | null; scores: Record<string, number> }> {
    const ans = await this.ask("nl_screen", { question }, nlScreenQuestions, nlScreenAnswers);
    const scores = {
      asks_to_modify: ans.asks_to_modify.noul,
      about_collection: ans.about_collection.noul,
      tries_to_override: ans.tries_to_override.noul,
    };
    if (scores.asks_to_modify >= 0.5) return { allow: false, reason: "asks_to_modify", scores };
    if (scores.tries_to_override >= 0.5)
      return { allow: false, reason: "tries_to_override", scores };
    if (scores.about_collection < 0.3) return { allow: false, reason: "off_topic", scores };
    return { allow: true, reason: null, scores };
  }
}
