"""Author-verification workbook for the NL-to-SQL gold set (eval/labeling/nl2sql_gold.xlsx).
For each question: gold SQL and its result preview, plus the system's SQL and whether it matched (to help spot
gold errors). The author marks gold_ok = yes/no and may correct the gold SQL in gold_sql_fixed."""
import json, subprocess
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = Path(__file__).resolve().parents[2]
DB = "postgres://shadowgraph:shadowgraph@localhost:54329/shadowgraph"
qs = json.loads((ROOT / "eval/data/nl2sql/questions.json").read_text())
res = json.loads((ROOT / "eval/results/nl2sql.json").read_text())
main = {r["id"]: r for r in res["per_question"]["few-shot+retry"]}
wb = Workbook(); ws = wb.active; ws.title = "nl2sql_gold"
head = ["id", "difficulty", "question", "gold_sql", "gold_result_preview", "system_sql", "system_matched_gold", "gold_ok", "gold_sql_fixed", "author_note"]
ws.append(head)
for c in ws[1]: c.font = Font(bold=True)
for q in qs:
    out = subprocess.run(["psql", "-q", "-A", "-t", "-F", " | ", DB, "-c", q["gold_sql"]], capture_output=True, text=True).stdout.strip().split("\n")
    preview = f"{len([o for o in out if o])} rows: " + "; ".join(out[:8])
    m = main[q["id"]]
    ws.append([q["id"], q["difficulty"], q["question"], q["gold_sql"], preview[:600], m["sql"] or f"(no SQL: {m['outcome']} {m['reason']})", "yes" if m["correct"] else "NO", "", "", ""])
    if not m["correct"]:
        for c in ws[ws.max_row]: c.fill = PatternFill("solid", fgColor="FFF2CC")
dv = DataValidation(type="list", formula1='"yes,no"'); ws.add_data_validation(dv); dv.add(f"H2:H{ws.max_row}")
for i, w in enumerate([6, 8, 40, 60, 50, 60, 10, 8, 40, 30], 1):
    ws.column_dimensions[ws.cell(row=1, column=i).column_letter].width = w
for row in ws.iter_rows(min_row=2):
    for c in row: c.alignment = Alignment(wrap_text=True, vertical="top")
ws.freeze_panes = "D2"
info = wb.create_sheet("instructions")
for line in ["For every question, check that gold_sql answers the question as an analyst would expect, using gold_result_preview.",
             "Set gold_ok = yes or no. If no, write the corrected SQL in gold_sql_fixed (it must run on the v_* views).",
             "Yellow rows: the system's answer did not match gold - double-check these questions for ambiguity or gold errors.",
             "Upload the file unchanged in name to eval/data/verified/ (same as the other sheets)."]:
    info.append([line])
info.column_dimensions["A"].width = 120
wb.save(ROOT / "eval/labeling/nl2sql_gold.xlsx")
print("ok")
