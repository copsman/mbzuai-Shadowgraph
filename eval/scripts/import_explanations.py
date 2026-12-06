"""Imports the author's blind explanation ratings (eval/data/verified/explanations.xlsx, built by
make_explanation_check.py) into eval/data/gold/explanations.json, which eval-explanations.ts then uses instead of
the AI raters. Also writes eval/results/explanations_author_check.json: how often the author agreed with the two AI
raters where they agreed with each other.
Run: python3 eval/scripts/import_explanations.py [path/to/explanations.xlsx]"""
import json
import sys
from pathlib import Path
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[2]
ALLOWED = {"A_correct": {"yes", "no"}, "B_correct": {"yes", "no"}, "preference": {"A", "B", "tie"}}


def norm(field: str, value) -> str:
    v = str(value or "").strip()
    return v if field == "preference" and v in ("A", "B") else v.lower()


def read_sheet(path: Path) -> list[dict]:
    ws = load_workbook(path, data_only=True)["explanations"]
    head = [c.value for c in ws[1]]
    rows = []
    for r in ws.iter_rows(min_row=2, values_only=True):
        d = dict(zip(head, r))
        if not d.get("item_id"):
            continue
        row = {"item_id": d["item_id"]}
        for field, allowed in ALLOWED.items():
            v = norm(field, d.get(field))
            if v not in allowed:
                raise SystemExit(f"{d['item_id']}: {field} must be one of {sorted(allowed)} (got {d.get(field)!r})")
            row[field] = v
        row["note"] = str(d.get("note") or "").strip()
        rows.append(row)
    return sorted(rows, key=lambda x: x["item_id"])


def agreement(author: list[dict], a: list[dict], b: list[dict]) -> dict:
    A = {r["item_id"]: r for r in a}
    B = {r["item_id"]: r for r in b}
    out = {}
    for field in ALLOWED:
        agreed = [r for r in author if A[r["item_id"]][field] == B[r["item_id"]][field]]
        same = sum(1 for r in agreed if r[field] == A[r["item_id"]][field])
        out[field] = {"ai_agreed": len(agreed), "author_same": same,
                      "author_changed": [r["item_id"] for r in agreed if r[field] != A[r["item_id"]][field]]}
    return out


def main() -> None:
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "eval/data/verified/explanations.xlsx"
    rows = read_sheet(path)
    sample = json.loads((ROOT / "eval/data/samples/explanations_blind.json").read_text())
    missing = {s["item_id"] for s in sample} - {r["item_id"] for r in rows}
    if missing:
        raise SystemExit(f"missing ratings for {sorted(missing)}")
    (ROOT / "eval/data/gold/explanations.json").write_text(json.dumps(rows, indent=2) + "\n")
    ann = ROOT / "eval/data/annotations"
    summary = {"n": len(rows), "method": "author rated blind (no AI ratings shown, sides not identified)",
               **agreement(rows, json.loads((ann / "annotator_A/explanations.json").read_text()),
                           json.loads((ann / "annotator_B/explanations.json").read_text()))}
    (ROOT / "eval/results/explanations_author_check.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
