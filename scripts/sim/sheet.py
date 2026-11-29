#!/usr/bin/env python3
"""Simulated-user spreadsheet tool over data/study/metadata.csv (the human study's baseline condition).
Mimics spreadsheet operations; every call is logged to $SIM_LOG (JSONL) for counting steps.
  filter <column> <text>        rows whose column contains text (case-insensitive)
  find <text>                   rows where any cell contains text
  sort <column> [desc]          show rows sorted by a column (first 40)
  near <column> <value> <n>     n rows around value after sorting by column (e.g. created_at)
  columns                       list column names
Output is capped at 40 rows, like a screenful."""
import csv, json, os, sys, datetime
CSV = os.path.join(os.path.dirname(__file__), "../../data/study/metadata.csv")
rows = list(csv.DictReader(open(CSV, newline="", encoding="utf-8")))
cmd, args = (sys.argv[1] if len(sys.argv) > 1 else "columns"), sys.argv[2:]
def log(n):
    if os.environ.get("SIM_LOG"):
        with open(os.environ["SIM_LOG"], "a") as f:
            f.write(json.dumps({"t": datetime.datetime.now(datetime.UTC).isoformat(), "tool": "sheet", "cmd": cmd, "args": args, "rows": n}) + "\n")
def out(rs):
    cols = ["file_name", "file_type", "title", "author", "last_modified_by", "company", "software", "camera_model", "created_at", "sha256"]
    print(" | ".join(cols))
    for r in rs[:40]:
        print(" | ".join((r.get(c) or "")[:60] for c in cols))
    if len(rs) > 40: print(f"... {len(rs) - 40} more rows")
    log(len(rs))
if cmd == "columns": print(", ".join(rows[0].keys())); log(0)
elif cmd == "filter": out([r for r in rows if args[1].lower() in (r.get(args[0]) or "").lower()])
elif cmd == "find": out([r for r in rows if any(args[0].lower() in (v or "").lower() for v in r.values())])
elif cmd == "sort": out(sorted([r for r in rows if r.get(args[0])], key=lambda r: r[args[0]], reverse=len(args) > 1 and args[1] == "desc"))
elif cmd == "near":
    s = sorted([r for r in rows if r.get(args[0])], key=lambda r: r[args[0]])
    i = next((k for k, r in enumerate(s) if r[args[0]] >= args[1]), 0); n = int(args[2]) if len(args) > 2 else 10
    out(s[max(0, i - n): i + n])
else: print("unknown command"); log(0)
