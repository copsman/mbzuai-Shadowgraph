"""Inter-annotator agreement (Cohen's kappa) between the two AI pre-annotations; writes eval/results/annotation_agreement.json."""
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def kappa(a, b):
    n = len(a)
    po = sum(x == y for x, y in zip(a, b)) / n
    ca, cb = Counter(a), Counter(b)
    pe = sum(ca[k] / n * cb[k] / n for k in set(a) | set(b))
    return 1.0 if pe == 1 else (po - pe) / (1 - pe)


out = {}
# name_pairs_confirm is the post-hoc fresh sample for identity v2 (docs/evaluation.md)
for kind in ["name_pairs", "files", "links", "name_pairs_confirm"]:
    if not (ROOT / f"eval/data/annotations/annotator_A/{kind}.json").exists():
        continue
    a = [r["label"] for r in json.loads((ROOT / f"eval/data/annotations/annotator_A/{kind}.json").read_text())]
    b = [r["label"] for r in json.loads((ROOT / f"eval/data/annotations/annotator_B/{kind}.json").read_text())]
    out[kind] = {"n": len(a), "agreement": sum(x == y for x, y in zip(a, b)) / len(a), "cohen_kappa": round(kappa(a, b), 4)}
(ROOT / "eval/results").mkdir(parents=True, exist_ok=True)
(ROOT / "eval/results/annotation_agreement.json").write_text(json.dumps(out, indent=2) + "\n")
print(json.dumps(out, indent=2))
