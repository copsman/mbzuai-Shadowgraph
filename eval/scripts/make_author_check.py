"""Blind spot-check sheet for the author: eval/labeling/author_check.xlsx, and its manifest
eval/data/samples/author_check.json (committed BEFORE any author label).

Sample (seeded, fixed in advance): every item the two AI annotators disagreed on, plus a random sample of agreed
items per kind and of the NL-to-SQL gold answers. The sheet shows the same evidence the annotators saw but NOT
their labels, and rows are shuffled, so the author's labels are an unanchored check of the AI consensus.
Run: python3 eval/scripts/make_author_check.py"""
import json
import random
import sys
from pathlib import Path

from openpyxl import Workbook, load_workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Alignment, Font
from openpyxl.worksheet.datavalidation import DataValidation

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_labeling_sheets import HEADERS, SETS, A, B, S, evidence  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
SEED = 20261204
N_AGREED = 10  # per kind
N_NL2SQL = 5
OUT = ROOT / "eval/labeling/author_check.xlsx"
MANIFEST = ROOT / "eval/data/samples/author_check.json"


def style(ws, head, wide):
    for c in ws[1]:
        c.font = Font(bold=True)
    for i, h in enumerate(head, 1):
        letter = ws.cell(row=1, column=i).column_letter
        ws.column_dimensions[letter].width = 60 if h in wide else 18
        for c in ws[letter][1:]:
            c.alignment = Alignment(wrap_text=True, vertical="top")
    ws.freeze_panes = "B2"


def dropdown(ws, head, column, values):
    dv = DataValidation(type="list", formula1='"' + ",".join(values) + '"', allow_blank=False)
    ws.add_data_validation(dv)
    letter = ws.cell(row=1, column=head.index(column) + 1).column_letter
    dv.add(f"{letter}2:{letter}{ws.max_row}")


def main():
    rng = random.Random(SEED)
    wb = Workbook()
    wb.remove(wb.active)
    manifest = {"seed": SEED, "agreed_per_kind": N_AGREED, "nl2sql": N_NL2SQL}
    for kind, labels in SETS.items():
        samples = {it["item_id"]: it for it in json.loads((S / f"{kind}.json").read_text())}
        a = {r["item_id"]: r["label"] for r in json.loads((A / f"{kind}.json").read_text())}
        b = {r["item_id"]: r["label"] for r in json.loads((B / f"{kind}.json").read_text())}
        disagree = sorted(i for i in a if a[i] != b.get(i))
        agreed = sorted(i for i in a if a[i] == b.get(i))
        picked = sorted(rng.sample(agreed, N_AGREED))
        manifest[kind] = {"disagreements": disagree, "agreed_sample": picked}
        ids = disagree + picked
        rng.shuffle(ids)
        ws = wb.create_sheet(kind)
        head = ["item_id", *HEADERS[kind], "final_label", "author_note"]
        ws.append(head)
        for i in ids:
            ev = [ILLEGAL_CHARACTERS_RE.sub(" ", v) if isinstance(v, str) else v for v in evidence(kind, samples[i])]
            ws.append([i, *ev, "", ""])
        dropdown(ws, head, "final_label", labels)
        style(ws, head, {h for h in HEADERS[kind] if any(w in h for w in ("preview", "seen in", "evidence", "metadata", "source"))})
    # NL-to-SQL: is the gold SQL the right answer to the question? (the system's own answer is not shown)
    src = load_workbook(ROOT / "eval/labeling/nl2sql_gold.xlsx", data_only=True)["nl2sql_gold"]
    shead = [c.value for c in src[1]]
    qs = {r[0]: dict(zip(shead, r)) for r in src.iter_rows(min_row=2, values_only=True) if r[0]}
    picked = sorted(rng.sample(sorted(qs), N_NL2SQL))
    manifest["nl2sql_gold"] = picked
    ws = wb.create_sheet("nl2sql")
    head = ["id", "difficulty", "question", "gold_sql", "gold_result_preview", "gold_ok", "gold_sql_fixed", "author_note"]
    ws.append(head)
    for q in picked:
        r = qs[q]
        ws.append([q, r["difficulty"], r["question"], r["gold_sql"], r["gold_result_preview"], "", "", ""])
    dropdown(ws, head, "gold_ok", ["yes", "no"])
    style(ws, head, {"question", "gold_sql", "gold_result_preview", "gold_sql_fixed"})
    info = wb.create_sheet("instructions", 0)
    for line in [
        "Blind spot-check of the AI labels. Label every row yourself from the evidence shown.",
        "The AI annotators' labels are hidden on purpose: your labels measure how often the AI consensus is right.",
        "Sheets links, name_pairs and files: choose final_label from the dropdown on every row; add author_note when the evidence is ambiguous.",
        "Sheet nl2sql: does gold_sql answer the question as an analyst would expect (see gold_result_preview)? Set gold_ok = yes or no; if no, write the corrected SQL in gold_sql_fixed (it must run on the v_* views).",
        "Label definitions: docs/labeling-guide.md. Do not reorder, add or delete rows.",
        "When done, save the file under the same name and put it in eval/data/verified/author_check.xlsx (upload it to the repository or send it to the agent).",
    ]:
        info.append([line])
    info.column_dimensions["A"].width = 140
    OUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUT)
    MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n")
    n = sum(len(manifest[k]["disagreements"]) + len(manifest[k]["agreed_sample"]) for k in SETS) + len(picked)
    parts = ", ".join(f"{k} {len(manifest[k]['disagreements'])}+{N_AGREED}" for k in SETS)
    print(f"{OUT.relative_to(ROOT)}: {n} items ({parts}, nl2sql {len(picked)})")


if __name__ == "__main__":
    main()
