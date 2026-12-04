import type { Category } from "@sg/core";

// NameContext and CategoryInput are type aliases, not interfaces, so they are plain JSON objects to TypeScript
// and can be sent to Jev as part of a state (JevState) without a cast.
export type NameContext = {
  /** Raw metadata value, e.g. "Smith, John" or "jsmith". */
  value: string;
  /** Up to three short descriptions of files where the value appears (title, organization, software, year). */
  seen_in: string[];
};

export interface SamePersonInput {
  a: NameContext;
  b: NameContext;
}

export type IdentityDecision = "same" | "review" | "different";

export interface SamePersonResult {
  decision: IdentityDecision;
  /** Probability that both values name the same person. */
  p_same: number;
  source: string;
  detail: Record<string, unknown>;
}

export type CategoryInput = {
  file_type: string | null;
  title: string | null;
  subject: string | null;
  software: string | null;
  page_count: number | null;
  organization: string | null;
};

export interface CategoryResult {
  category: Category;
  /** Probability of the chosen category (calibrated for Jev; self-reported for GPT; 1 for rules). */
  confidence: number;
  probabilities: Partial<Record<Category, number>>;
  source: string;
  detail: Record<string, unknown>;
}

/** Common interface for Jev, GPT and the rule baselines, so all are evaluated on identical inputs (ADR-005). */
export interface DecisionModel {
  readonly id: string;
  samePerson(input: SamePersonInput): Promise<SamePersonResult>;
  categorize(input: CategoryInput): Promise<CategoryResult>;
}
