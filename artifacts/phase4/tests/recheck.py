"""Recheck saved, fully trusted transcripts after improving number handling."""

import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, "services/audio-pipeline/app")
from toeic import assess
from toeic_bank import BANK

rows = json.loads(Path("artifacts/phase4/evidence/local.json").read_text())
stats = Counter()
for r in rows:
    key = r["id"]
    kind = BANK[key]["kind"]
    stats[kind, r["status"]] += 1
    if r["status"] != "checked":
        continue
    text = r["recognized"]
    now = assess(key, text, text, {}, [])
    assert all(not c["quote"] or c["quote"] in text for c in now["checks"])
    stats[kind, "matched"] += int(now["coverage"])
    if now["coverage"] != r["coverage"]:
        print(key, text, r["coverage"], "->", now["coverage"], now["checks"])
print("category checked partial withheld matched")
for kind in dict.fromkeys(q["kind"] for q in BANK.values()):
    print(
        kind, *(stats[kind, s] for s in ("checked", "partial", "withheld", "matched"))
    )
print("No changes to withheld or uncertain evidence")
