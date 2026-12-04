"""Imports the author's filled spot-check sheet (eval/data/verified/author_check.xlsx, from make_author_check.py)
into eval/data/checked/<kind>.json. The rows must be exactly the committed sample (eval/data/samples/author_check.json)
and every label must be filled from the allowed set; otherwise nothing is written.
Then run: AI_CACHE_MODE=replay pnpm eval:all --skip-perf && pnpm eval:gate
Run: python3 eval/scripts/import_author_check.py [path/to/author_check.xlsx]"""
import json
import sys
from pathlib import Path

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_labeling_sheets import SETS  # noqa: E402

SHEET = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "eval/data/verified/author_check.xlsx"
MANIFEST = json.loads((ROOT / "eval/data/samples/author_check.json").read_text())
OUT = ROOT / "eval/data/checked"


def rows(ws):
    head = [c.value for c in ws[1]]
    return [dict(zip(head, r)) for r in ws.iter_rows(min_row=2, values_only=True) if r[0]]


def text(v):
    return str(v).strip() if v is not None else ""


def main():
    wb = load_workbook(SHEET, data_only=True)
    errors, out = [], {}
    for kind, allowed in SETS.items():
        expected = set(MANIFEST[kind]["disagreements"]) | set(MANIFEST[kind]["agreed_sample"])
        got = rows(wb[kind])
        ids = {text(r["item_id"]) for r in got}
        if ids != expected:
            errors.append(f"{kind}: rows differ from the committed sample (missing {sorted(expected - ids)}, extra {sorted(ids - expected)})")
        for r in got:
            label = text(r["final_label"])
            if label not in allowed:
                errors.append(f"{kind} {r['item_id']}: final_label {label or '(empty)'} is not one of {allowed}")
        out[kind] = sorted(
            ({"item_id": text(r["item_id"]), "label": text(r["final_label"]), "note": text(r.get("author_note"))} for r in got),
            key=lambda x: x["item_id"],
        )
    got = rows(wb["nl2sql"])
    if {text(r["id"]) for r in got} != set(MANIFEST["nl2sql_gold"]):
        errors.append("nl2sql: rows differ from the committed sample")
    for r in got:
        if text(r["gold_ok"]) not in ("yes", "no"):
            errors.append(f"nl2sql {r['id']}: gold_ok must be yes or no")
        elif text(r["gold_ok"]) == "no" and not text(r["gold_sql_fixed"]):
            errors.append(f"nl2sql {r['id']}: gold_ok is no but gold_sql_fixed is empty")
    out["nl2sql_gold"] = sorted(
        ({"id": text(r["id"]), "gold_ok": text(r["gold_ok"]), "gold_sql_fixed": text(r["gold_sql_fixed"]) or None, "note": text(r.get("author_note"))} for r in got),
        key=lambda x: x["id"],
    )
    if errors:
        print("Not imported:\n  " + "\n  ".join(errors))
        sys.exit(1)
    OUT.mkdir(parents=True, exist_ok=True)
    for name, data in out.items():
        (OUT / f"{name}.json").write_text(json.dumps(data, indent=2) + "\n")
    wrong = [r["id"] for r in out["nl2sql_gold"] if r["gold_ok"] == "no"]
    print(f"imported {sum(len(v) for v in out.values())} items into {OUT.relative_to(ROOT)}/" + (f"; NL-to-SQL gold to correct: {wrong}" if wrong else ""))


if __name__ == "__main__":
    main()
