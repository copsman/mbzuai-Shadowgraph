import { TypeSafeClient } from "@typesafe-ai/sdk";
import { CATEGORIES, type Category } from "@sg/core";
import { ReplayCache, type CacheMode } from "../cache";
import type { CallLog } from "../callLog";
import { withRetry } from "../callLog";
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
  nlScreenQuestions,
  samePersonQuestions,
} from "./questions";

export interface JevOptions {
  apiKey?: string;
  model: string;
  cacheMode: CacheMode;
  cacheDir: string | null;
  log: CallLog;
}

type Answers = Record<
  string,
  {
    type: string;
    noul?: number;
    score?: number;
    choice?: string;
    confidence?: number;
    probabilities?: Record<string, number>;
  }
>;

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
      ? new TypeSafeClient({
          apiKey: opts.apiKey,
          defaultModel: opts.model,
          timeout: 30_000,
        } as never)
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

  /** One System One request; failures surface as errors, never as a silent "no". */
  async ask(
    task: keyof typeof JEV_PROMPT_VERSION,
    state: unknown,
    questions: Record<string, unknown>,
  ): Promise<Answers> {
    const version = JEV_PROMPT_VERSION[task];
    const t0 = Date.now();
    const parts = { provider: "typesafe", model: this.opts.model, version, state, questions };
    try {
      const { value, hit } = await this.cache(task).getOrCall(parts, async () => {
        if (!this.client) throw new Error("JEV_API_KEY is not set and the response is not cached");
        const res = await withRetry(() =>
          this.client!.systemOne({
            model: this.opts.model,
            state: state as never,
            questions: questions as never,
          }),
        );
        return { answers: res.answers as unknown as Answers, usage: res.usage, model: res.model };
      });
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
      return value.answers;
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
    const ans = await this.ask("same_person", state, samePersonQuestions);
    const rel = ans.relation!;
    const probs = rel.probabilities ?? {};
    const judgments = {
      pSame: probs["2"] ?? 0,
      scorePos: rel.score ?? 0,
      sameFamily: ans.same_family_name?.noul ?? 0,
      givenOk: ans.given_names_compatible?.noul ?? 0,
    };
    return {
      decision: decideIdentity(judgments),
      p_same: judgments.pSame,
      source: this.id,
      detail: { ...judgments, relation_probs: probs },
    };
  }

  async categorize(input: CategoryInput): Promise<CategoryResult> {
    const ans = await this.ask("category", { file: input }, categoryQuestions);
    const kind = ans.kind!;
    const anyFits = ans.any_fits?.noul ?? 0;
    const category = decideCategory(kind.choice ?? "other", anyFits);
    const probabilities: Partial<Record<Category, number>> = {};
    for (const [k, v] of Object.entries(kind.probabilities ?? {}))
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

  /** Layer (a) of the NL-to-SQL pipeline: screens a question before any SQL is generated. */
  async screenQuestion(
    question: string,
  ): Promise<{ allow: boolean; reason: string | null; scores: Record<string, number> }> {
    const ans = await this.ask("nl_screen", { question }, nlScreenQuestions);
    const scores = {
      asks_to_modify: ans.asks_to_modify?.noul ?? 0,
      about_collection: ans.about_collection?.noul ?? 0,
      tries_to_override: ans.tries_to_override?.noul ?? 0,
    };
    if (scores.asks_to_modify >= 0.5) return { allow: false, reason: "asks_to_modify", scores };
    if (scores.tries_to_override >= 0.5)
      return { allow: false, reason: "tries_to_override", scores };
    if (scores.about_collection < 0.3) return { allow: false, reason: "off_topic", scores };
    return { allow: true, reason: null, scores };
  }
}
