"""Converts the author-verified workbooks (eval/data/verified/*.xlsx) into gold JSON (eval/data/gold/*.json)
and records how often the author changed the AI pre-annotation. NL-to-SQL gold answers the author corrected
(nl2sql_gold.xlsx) go to eval/data/gold/nl2sql_gold.json, which eval-nl2sql.ts applies.
Run: python3 eval/scripts/import_verified.py"""
import json
from pathlib import Path
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[2]
VER, GOLD = ROOT / "eval/data/verified", ROOT / "eval/data/gold"
GOLD.mkdir(parents=True, exist_ok=True)
summary = {}
for kind in ["name_pairs", "files", "links"]:  # explanations: import_explanations.py
    path = VER / f"{kind}.xlsx"
    if not path.exists():
        continue
    ws = load_workbook(path, data_only=True)[kind]
    head = [c.value for c in ws[1]]
    rows = []
    for r in ws.iter_rows(min_row=2, values_only=True):
        d = dict(zip(head, r))
        if not d.get("item_id"):
            continue
        final = (d.get("final_label") or "").strip()
        if not final:
            raise SystemExit(f"{kind}: {d['item_id']} has no final_label - verification incomplete")
        rows.append({"item_id": d["item_id"], "label": final, "ai_label_1": d.get("ai_label_1"), "ai_label_2": d.get("ai_label_2"),
                     "changed_by_author": final not in (d.get("ai_label_1"), d.get("ai_label_2")) or (d.get("ai_label_1") != d.get("ai_label_2") and False),
                     "author_note": d.get("author_note") or ""})
    rows.sort(key=lambda x: x["item_id"])
    (GOLD / f"{kind}.json").write_text(json.dumps(rows, indent=2) + "\n")
    agreed = [x for x in rows if x["ai_label_1"] == x["ai_label_2"]]
    summary[kind] = {"n": len(rows), "author_changed_agreed_label": sum(1 for x in agreed if x["label"] != x["ai_label_1"]),
                     "agreed": len(agreed), "disagreements_resolved": len(rows) - len(agreed),
                     "author_correction_rate": sum(1 for x in agreed if x["label"] != x["ai_label_1"]) / max(1, len(agreed))}
# NL-to-SQL gold answers: the author confirms each gold query or supplies a corrected one (gold_ok = yes/no)
path = VER / "nl2sql_gold.xlsx"
if path.exists():
    ws = load_workbook(path, data_only=True)["nl2sql_gold"]
    head = [c.value for c in ws[1]]
    gold_rows = []
    for r in ws.iter_rows(min_row=2, values_only=True):
        d = dict(zip(head, r))
        if not d.get("id"):
            continue
        ok = str(d.get("gold_ok") or "").strip().lower()
        fixed = str(d.get("gold_sql_fixed") or "").strip()
        if ok not in ("yes", "no"):
            raise SystemExit(f"nl2sql_gold: {d['id']} gold_ok must be yes or no - verification incomplete")
        if ok == "no" and not fixed:
            raise SystemExit(f"nl2sql_gold: {d['id']} gold_ok is no but gold_sql_fixed is empty")
        gold_rows.append({"id": d["id"], "gold_ok": ok, "gold_sql_fixed": fixed if ok == "no" else None,
                          "author_note": d.get("author_note") or ""})
    gold_rows.sort(key=lambda x: x["id"])
    (GOLD / "nl2sql_gold.json").write_text(json.dumps(gold_rows, indent=2) + "\n")
    nl2sql_summary = {"n": len(gold_rows), "confirmed": sum(1 for x in gold_rows if x["gold_ok"] == "yes"),
                      "corrected": [x["id"] for x in gold_rows if x["gold_ok"] == "no"]}
    (ROOT / "eval/results/nl2sql_gold_verification.json").write_text(json.dumps(nl2sql_summary, indent=2) + "\n")
    print(json.dumps({"nl2sql_gold": nl2sql_summary}, indent=2))

out = ROOT / "eval/results/annotation_verification.json"
out.write_text(json.dumps(summary, indent=2) + "\n")
print(json.dumps(summary, indent=2))
