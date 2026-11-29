import { baselineSamePerson, normalizeName, type Category } from "@sg/core";
import type {
  CategoryInput,
  CategoryResult,
  DecisionModel,
  SamePersonInput,
  SamePersonResult,
} from "./types";

/**
 * String-similarity + rule baselines (the proposal's comparison point). Rules were written before
 * looking at the evaluation labels and are not tuned on them.
 */
export class RuleBaseline implements DecisionModel {
  readonly id = "baseline-rules";

  async samePerson(input: SamePersonInput): Promise<SamePersonResult> {
    const a = normalizeName(input.a.value);
    const b = normalizeName(input.b.value);
    if (!a || !b) return { decision: "different", p_same: 0, source: this.id, detail: {} };
    const r = baselineSamePerson(a, b);
    return {
      decision: r.same ? "same" : "different",
      p_same: r.same ? 1 : 0,
      source: this.id,
      detail: { jaro_winkler: r.score },
    };
  }

  async categorize(input: CategoryInput): Promise<CategoryResult> {
    const category = ruleCategory(input);
    return {
      category,
      confidence: 1,
      probabilities: { [category]: 1 },
      source: this.id,
      detail: {},
    };
  }
}

export function ruleCategory(x: CategoryInput): Category {
  const t = (x.file_type ?? "").toUpperCase();
  const title = `${x.title ?? ""} ${x.subject ?? ""}`.toLowerCase();
  const sw = (x.software ?? "").toLowerCase();
  if (["JPEG", "GIF", "PNG", "TIFF", "BMP"].includes(t)) return "image";
  if (["PPT", "PPTX"].includes(t) || sw.includes("powerpoint")) return "presentation";
  if (["XLS", "XLSX", "CSV", "XML", "DBF"].includes(t) || sw.includes("excel")) return "dataset";
  if (/\b(form|application|questionnaire|checklist|worksheet|template)\b/.test(title))
    return "form";
  if (["PDF", "DOC", "DOCX", "RTF", "HTML", "TXT", "PS", "WPD"].includes(t)) return "report";
  return "other";
}
