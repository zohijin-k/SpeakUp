"""Verify paired PCM source files, preserve only scores for external samples."""

import json
from pathlib import Path

ev = Path("artifacts/phase5.1/evidence")
for sample, n in (("probes", 20), ("public", 16)):
    ids = None
    for model in ["base", "small", "medium"]:
        label = sample + "-" + model
        rows = [
            json.loads(line)
            for line in (ev / (label + ".jsonl")).read_text().splitlines()
        ]
        summary = json.loads((ev / (label + ".log")).read_text().splitlines()[-1])
        assert len(rows) == summary["n"] == n
        keys = [(r["id"], r["sha"]) for r in rows]
        assert ids is None or ids == keys
        ids = keys
        for field in ["words", "errors"]:
            assert sum(r[field] for r in rows) == summary[field]
        print(label, json.dumps(summary))
        if sample == "public":
            assert all("text" not in r for r in rows)
            for speaker in ["HJK", "HKK"]:
                group = [r for r in rows if r["id"].startswith(speaker)]
                assert len(group) == 8
                print(
                    speaker,
                    sum(r["errors"] for r in group),
                    "/",
                    sum(r["words"] for r in group),
                )
        else:
            for key in ["key", "number", "time", "place", "error", "filler"]:
                tagged = [r for r in rows if key in r]
                assert (
                    len(tagged) == summary[key + "_n"]
                    and sum(r[key] for r in tagged) == summary[key]
                )
                print(key, "misses", [r["id"] for r in tagged if not r[key]])
