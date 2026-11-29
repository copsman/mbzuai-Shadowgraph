import { existsSync } from "node:fs";
import path from "node:path";
import { ROOT, readJson } from "./lib";

export interface Gold {
  labels: Map<string, string>;
  source: "author-verified" | "provisional-ai-consensus";
  excluded: number;
}

/**
 * Gold labels: author-verified (eval/data/gold/<kind>.json, from import_verified.py) when available;
 * otherwise PROVISIONAL labels = items where both AI annotators agree (disagreements excluded).
 * Every result records which source was used.
 */
export function loadGold(kind: "name_pairs" | "name_pairs_dev" | "files" | "links"): Gold {
  const verified = path.join(ROOT, `eval/data/gold/${kind}.json`);
  if (existsSync(verified)) {
    const rows = readJson<{ item_id: string; label: string }[]>(`eval/data/gold/${kind}.json`);
    return {
      labels: new Map(rows.map((r) => [r.item_id, r.label])),
      source: "author-verified",
      excluded: 0,
    };
  }
  const a = readJson<{ item_id: string; label: string }[]>(
    `eval/data/annotations/annotator_A/${kind}.json`,
  );
  const b = new Map(
    readJson<{ item_id: string; label: string }[]>(
      `eval/data/annotations/annotator_B/${kind}.json`,
    ).map((r) => [r.item_id, r.label]),
  );
  const labels = new Map<string, string>();
  let excluded = 0;
  for (const r of a) {
    if (b.get(r.item_id) === r.label) labels.set(r.item_id, r.label);
    else excluded++;
  }
  return { labels, source: "provisional-ai-consensus", excluded };
}
