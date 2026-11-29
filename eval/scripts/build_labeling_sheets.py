"""Builds the author-verification workbooks (eval/labeling/*.xlsx) from the two AI pre-annotations.

Rows where the annotators disagree come first and have an EMPTY final_label: the author must decide.
Rows where they agree have final_label pre-filled with the agreed label; the author confirms or changes it.
Run: python3 eval/scripts/build_labeling_sheets.py
"""
import json
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = Path(__file__).resolve().parents[2]
S = ROOT / "eval/data/samples"
A = ROOT / "eval/data/annotations/annotator_A"
B = ROOT / "eval/data/annotations/annotator_B"
OUT = ROOT / "eval/labeling"

SETS = {
    "name_pairs": ["same", "different", "not_a_person"],
    "files": ["report", "form", "dataset", "presentation", "image", "other"],
    "links": ["valid", "invalid"],
}


def evidence(kind, it):
    if kind == "name_pairs":
        return (it["a"]["value"], " | ".join(it["a"]["seen_in"]), it["b"]["value"], " | ".join(it["b"]["seen_in"]))
    if kind == "files":
        m = it["metadata"]
        meta = "; ".join(f"{k}={v}" for k, v in m.items() if v not in (None, ""))
        return (meta, it["content_preview"][:500])
    src = it["source_file"] or {}
    fields = "; ".join(f"{f['field']}={f['value']}" for f in it["evidence"]["fields"])
    tgt = it["target"] or {}
    tlabel = tgt.get("display_name") or tgt.get("title") or " ".join(str(tgt.get(k, "")) for k in ("make", "model")).strip() or str(tgt.get("source_path", ""))
    src_s = f"{src.get('source_path')} | title={src.get('title')} | author={src.get('author')} | org={src.get('company')} | software={src.get('software')} | created={src.get('created_at')}"
    return (it["rule"], fields, src_s, f"{it['target_type']}: {tlabel}")


HEADERS = {
    "name_pairs": ["name A", "A seen in", "name B", "B seen in"],
    "files": ["metadata (what the models see)", "content preview (annotators only)"],
    "links": ["link type", "evidence fields", "source file", "target"],
}


def build(kind, labels):
    samples = json.loads((S / f"{kind}.json").read_text())
    a = {r["item_id"]: r for r in json.loads((A / f"{kind}.json").read_text())}
    b = {r["item_id"]: r for r in json.loads((B / f"{kind}.json").read_text())}
    rows = []
    for it in samples:
        ia, ib = a[it["item_id"]], b[it["item_id"]]
        agree = ia["label"] == ib["label"]
        rows.append((0 if agree else -1, it, ia, ib, agree))
    rows.sort(key=lambda r: (r[0], r[1]["item_id"]))
    wb = Workbook()
    ws = wb.active
    ws.title = kind
    head = ["item_id", *HEADERS[kind], "ai_label_1", "ai_note_1", "ai_label_2", "ai_note_2", "agree", "final_label", "author_note"]
    ws.append(head)
    for c in ws[1]:
        c.font = Font(bold=True)
    final_col = head.index("final_label") + 1
    for _, it, ia, ib, agree in rows:
        safe = [ILLEGAL_CHARACTERS_RE.sub(" ", v) if isinstance(v, str) else v for v in evidence(kind, it)]
        ws.append([it["item_id"], *safe, ia["label"], ia.get("note", ""), ib["label"], ib.get("note", ""), "yes" if agree else "NO", ia["label"] if agree else "", ""])
        if not agree:
            for c in ws[ws.max_row]:
                c.fill = PatternFill("solid", fgColor="FFF2CC")
    dv = DataValidation(type="list", formula1='"' + ",".join(labels) + '"', allow_blank=False)
    ws.add_data_validation(dv)
    col = ws.cell(row=1, column=final_col).column_letter
    dv.add(f"{col}2:{col}{ws.max_row}")
    for i, h in enumerate(head, 1):
        letter = ws.cell(row=1, column=i).column_letter
        ws.column_dimensions[letter].width = 60 if "preview" in h or "seen in" in h or "evidence" in h or "metadata" in h or "source" in h else 18
        for c in ws[letter][1:]:
            c.alignment = Alignment(wrap_text=True, vertical="top")
    ws.freeze_panes = "B2"
    info = wb.create_sheet("instructions")
    for line in [
        "Verify every row. The final_label column is the gold label used in the evaluation.",
        "Yellow rows: the two AI annotators disagree; final_label is empty and must be filled.",
        "Other rows: final_label is pre-filled with the agreed AI label; confirm or change it.",
        "Use the dropdown in final_label. Add a short author_note when you change a label.",
        "Definitions: docs/labeling-guide.md. Save and upload this file to eval/data/verified/ unchanged in name.",
    ]:
        info.append([line])
    info.column_dimensions["A"].width = 120
    OUT.mkdir(parents=True, exist_ok=True)
    wb.save(OUT / f"{kind}.xlsx")
    return sum(1 for r in rows if not r[4]), len(rows)


if __name__ == "__main__":
    for kind, labels in SETS.items():
        dis, n = build(kind, labels)
        print(f"{kind}: {n} rows, {dis} disagreements")
