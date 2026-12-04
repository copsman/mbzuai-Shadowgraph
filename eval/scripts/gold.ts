import { existsSync } from "node:fs";
import path from "node:path";
import { mergeGold, type GoldSource, type LabelRow } from "./authorCheck";
import { ROOT, readJson } from "./lib";

export interface Gold {
  labels: Map<string, string>;
  source: GoldSource;
  excluded: number;
}

/**
 * Gold labels, in order of strength:
 *   1. author-verified: every item checked (eval/data/gold/<kind>.json, from import_verified.py);
 *   2. ai-consensus-author-checked: the AI consensus, with the author's blind labels for a random sample and the
 *      decided disagreements (eval/data/checked/<kind>.json, from import_author_check.py; see authorCheck.ts);
 *   3. provisional-ai-consensus: items both AI annotators agree on, disagreements excluded.
 * Every result records which source was used.
 */
export function loadGold(
  kind: "name_pairs" | "name_pairs_dev" | "name_pairs_confirm" | "files" | "links",
): Gold {
  if (existsSync(path.join(ROOT, `eval/data/gold/${kind}.json`))) {
    const rows = readJson<LabelRow[]>(`eval/data/gold/${kind}.json`);
    return {
      labels: new Map(rows.map((r) => [r.item_id, r.label])),
      source: "author-verified",
      excluded: 0,
    };
  }
  const a = readJson<LabelRow[]>(`eval/data/annotations/annotator_A/${kind}.json`);
  const b = readJson<LabelRow[]>(`eval/data/annotations/annotator_B/${kind}.json`);
  const checkedFile = `eval/data/checked/${kind}.json`;
  const checked = existsSync(path.join(ROOT, checkedFile))
    ? readJson<LabelRow[]>(checkedFile)
    : null;
  const { labels, source, excluded } = mergeGold(a, b, checked);
  return { labels, source, excluded };
}
