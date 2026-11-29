#!/usr/bin/env python3
"""Logs a task boundary for the simulated-user benchmark: mark.py start A1 | mark.py end A1 "answer text"."""
import datetime, json, os, sys
event, task = sys.argv[1], sys.argv[2]
with open(os.environ["SIM_LOG"], "a") as f:
    f.write(json.dumps({"t": datetime.datetime.now(datetime.UTC).isoformat(), "tool": "mark", "event": event, "task": task, "answer": " ".join(sys.argv[3:]) if event == "end" else None}) + "\n")
print(f"{event} {task}")
