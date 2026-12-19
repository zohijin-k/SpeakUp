"""Counterfactual: same text, without the acoustic gate. Does not alter scores."""

import json
import sys
from pathlib import Path

sys.path.insert(0, "services/audio-pipeline/app")
import opic
import toeic

ev = Path("artifacts/phase5.1/evidence")
for part in ("opic", "final"):
    for line in (ev / (part + "-after.jsonl")).read_text().splitlines():
        r = json.loads(line)
        if not r["text"]:
            continue

        def label(task, labels=r["tasks"]):
            if labels:
                return (
                    "".join(
                        str(i) for i, k in enumerate(labels, 1) if k in task["evidence"]
                    )
                    or "-"
                )
            return {True: "yes", False: "no", None: "?"}[task["coverage"]]

        raw = r["auto"]["text"]
        a = label(r["auto"]["task"])
        c = label(r["review"])
        if a == r["expect"] and c == a:
            continue
        fn = opic.assess if r["tasks"] else toeic.assess
        task = fn(r["q"], raw, raw, {}, []) if raw else None
        assert not task or task["status"] != "failed"
        b = label(task) if task else "no speech"
        print(
            json.dumps(
                {
                    "id": r["id"],
                    "expected": r["expect"],
                    "abc": [a, b, c],
                    "state": r["auto"]["review"]["state"],
                    "uncertain": r["auto"]["uncertain"],
                    "raw": raw,
                    "same": task,
                },
                ensure_ascii=False,
            ),
            flush=True,
        )
