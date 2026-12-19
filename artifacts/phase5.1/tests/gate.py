"""Hard regression conditions per exam and mode. Report the 85% target separately."""

import json
import math
from pathlib import Path

ev = Path("artifacts/phase5.1/evidence")


def summaries(part, version):
    result = {}
    for line in (ev / f"{part}-{version}.log").read_text().splitlines():
        if line.startswith("controls"):
            continue
        exam, mode, raw = line.split(" ", 2)
        result[exam, mode] = json.loads(raw)
    return result


passed = True
for part in ["toeic", "opic", "final"]:
    pre = summaries(part, "before")
    post = summaries(part, "after")
    assert pre.keys() == post.keys()
    for (exam, mode), b in post.items():
        a = pre[exam, mode]
        assert (a["n"], a["clean"], a["targets"]) == (b["n"], b["clean"], b["targets"])
        ok = b["false_edits"] <= a["false_edits"] and len(b["unsupported"]) <= len(
            a["unsupported"]
        )
        print(
            "PASS" if ok else "REJECT",
            part,
            exam,
            mode,
            "false edits",
            a["false_edits"],
            b["false_edits"],
            "unsupported",
            a["unsupported"],
            b["unsupported"],
        )
        passed &= ok
        if exam == "opic" and mode == "auto":
            print(
                "target",
                part,
                "met" if b["matches"] >= math.ceil(0.85 * b["n"]) else "missed",
                b["matches"],
                "/",
                b["n"],
            )
    for version in ["before", "after"]:
        rows = [
            json.loads(x)
            for x in (ev / f"{part}-{version}.jsonl").read_text().splitlines()
        ]
        for r in rows:
            if not r["text"]:
                assert (
                    not r["auto"]["text"] and r["auto"]["task"]["status"] == "withheld"
                )
            if not r.get("tasks") or r.get("review") is None:
                continue
            assert (
                r["auto"]["task"]["status"] != "failed"
                and r["review"]["status"] != "failed"
            )
assert passed
