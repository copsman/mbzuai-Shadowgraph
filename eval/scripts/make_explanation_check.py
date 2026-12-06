"""Builds the author's blind rating sheet for the edge-explanation sample (eval/labeling/explanations.xlsx).

The sheet shows each link's evidence and the two explanations, A and B, in the blind order of
eval/data/samples/explanations_blind.json. It shows no AI rating and does not say which side is the template, so the
author's rating is not anchored on the AI raters. The author fills A_correct, B_correct and preference for every
item, saves the file to eval/data/verified/explanations.xlsx, and runs import_explanations.py.
Run: python3 eval/scripts/make_explanation_check.py"""
import json
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = Path(__file__).resolve().parents[2]
SHEET = "explanations"
COLUMNS = ["item_id", "link_rule", "source", "target", "evidence", "explanation_A", "explanation_B",
           "A_correct", "B_correct", "preference", "note"]
INSTRUCTIONS = [
    "Rate every row; the import stops if a rating is missing. About 30 seconds per row.",
    "Each row is one link between a file and a person, program, device or another file, with the metadata evidence that",
    "created it and two one-sentence explanations, A and B, in random order. You are not told how they were produced.",
    "",
    "A_correct / B_correct = yes when every statement in the sentence is supported by the evidence (values quoted",
    "correctly, no invented names, numbers or dates) AND it correctly says why the two items are connected.",
    "Mild hedging such as 'suggests' is fine; claiming certainty about intent is not. Otherwise no.",
    "preference = the sentence you would rather show an analyst: accurate first, then clear and concise; tie if equal.",
    "note = optional, e.g. why you said no.",
    "",
    "Same rules as docs/labeling-guide.md section 5. Save the finished file as eval/data/verified/explanations.xlsx.",
]


def evidence_text(evidence: dict) -> str:
    parts = []
    for f in evidence.get("fields", []):
        parts.append(f"{f.get('field')} = {f.get('value')}" + (f" (file {f['file_id']})" if f.get("file_id") else ""))
    for k, v in evidence.items():
        if k != "fields":
            parts.append(f"{k} = {v}")
    return "; ".join(parts)


def main() -> None:
    items = json.loads((ROOT / "eval/data/samples/explanations_blind.json").read_text())
    wb = Workbook()
    ws = wb.active
    ws.title = SHEET
    ws.append(COLUMNS)
    for it in items:
        ws.append([it["item_id"], it["rule"], it["source"], it["target"], evidence_text(it["evidence"]),
                   it["explanation_A"], it["explanation_B"], None, None, None, None])
    widths = {"A": 9, "B": 16, "C": 34, "D": 22, "E": 40, "F": 48, "G": 48, "H": 11, "I": 11, "J": 11, "K": 30}
    for col, w in widths.items():
        ws.column_dimensions[col].width = w
    fill = PatternFill("solid", fgColor="FFF2CC")
    for row in ws.iter_rows(min_row=2):
        for c in row:
            c.alignment = Alignment(wrap_text=True, vertical="top")
        for c in row[7:10]:
            c.fill = fill
    for c in ws[1]:
        c.font = Font(bold=True)
    ws.freeze_panes = "B2"
    yes_no = DataValidation(type="list", formula1='"yes,no"', allow_blank=True)
    pref = DataValidation(type="list", formula1='"A,B,tie"', allow_blank=True)
    ws.add_data_validation(yes_no)
    ws.add_data_validation(pref)
    yes_no.add(f"H2:I{len(items) + 1}")
    pref.add(f"J2:J{len(items) + 1}")
    info = wb.create_sheet("instructions")
    for line in INSTRUCTIONS:
        info.append([line])
    info.column_dimensions["A"].width = 120
    out = ROOT / "eval/labeling/explanations.xlsx"
    wb.save(out)
    print(f"wrote {out.relative_to(ROOT)} ({len(items)} items)")


if __name__ == "__main__":
    main()
