"""Apply the frozen endpoint definitions independently for each exam and input mode."""

import json
import math
import statistics
import sys
from collections import Counter
from pathlib import Path

ev = Path("artifacts/phase5.1/evidence")
part, v = sys.argv[1:]


def read(version):
    return [
        json.loads(s) for s in (ev / f"{part}-{version}.jsonl").read_text().splitlines()
    ]


rows = read(v)
base = read("before")
assert len(rows) == len(base) == {"final": 50, "toeic": 70, "opic": 50}[part]
for row, old in zip(rows, base, strict=True):
    for key in ["id", "sha", "q", "expect", "edit", "text", "kind"]:
        assert row.get(key) == old.get(key)


def score(r, mode):
    raw = r["auto"]
    src = raw["text"] if mode == "auto" else r["text"]
    t = raw["task"] if mode == "auto" else r["review"]
    labels = r["tasks"]
    expected = r.get("expect")
    if labels:
        quotes = list(t["evidence"].values())
        got = (
            "".join(
                str(i) for i, label in enumerate(labels, 1) if label in t["evidence"]
            )
            or "-"
        )
        extra = bool(set(got.strip("-")) - set(expected.strip("-")))
    else:
        quotes = [c["quote"] for c in t["checks"] if c["quote"]]
        got = {True: "yes", False: "no", None: "?"}[t["coverage"]]
        extra = got == "yes" and expected == "no"
    edits = [e["source"] + ">" + e["replacement"] for e in t["grammar"]]
    absent = any(q not in src for q in quotes) or any(
        e["sentence"] not in src or e["source"] not in e["sentence"]
        for e in t["grammar"]
    )
    wrong = any(edit != r["edit"] for edit in edits)
    hit = expected == got if expected else None
    check = (
        raw["review"]["state"] not in ["clear", "agreed", "silent"]
        if "review" in raw
        else bool(
            raw["uncertain"]
            or t["status"] == "withheld"
            or (not labels and t["status"] != "checked")
        )
    )
    return {
        "id": r["id"],
        "got": got,
        "expected": expected,
        "match": hit,
        "unsupported": bool(absent or extra or wrong),
        "grammar_hit": r["edit"] in edits,
        "clean": r["edit"] == "-",
        "edits": edits,
        "status": t["status"],
        "absent": absent,
        "review": check if mode == "auto" else None,
        "s": raw["seconds"] if mode == "auto" else t["seconds"],
    }


for exam in ["toeic", "opic"]:
    samples = [r for r in rows if bool(r["tasks"]) == (exam == "opic")]
    if not samples:
        continue
    sound = [r for r in samples if r["text"] and r["type"] != "fragment"]
    auto = [score(r, "auto") for r in sound]
    review = [score(r, "review") for r in sound]
    for mode, items in [("auto", auto), ("review", review)]:
        status = Counter(i["status"] for i in items)
        times = sorted(i["s"] for i in items)
        normal = [i for i in items if i["clean"] and i["expected"] in ("12", "yes")]
        bad = [i["id"] for i in items if i["match"] is False]
        unsupported = [i["id"] for i in items if i["unsupported"]]
        summary = {
            "n": len(items),
            "status": dict(status),
            "captures": sum(i["grammar_hit"] for i in items),
            "targets": sum(not i["clean"] for i in items),
            "correct_edits": sum(
                i["edits"].count(r["edit"]) for r, i in zip(sound, items, strict=True)
            ),
            "proposals": sum(len(i["edits"]) for i in items),
            "false_edits": sum(i["clean"] and bool(i["edits"]) for i in items),
            "clean": sum(i["clean"] for i in items),
            "unsupported": unsupported,
            "absent": sum(i["absent"] for i in items),
            "p50": round(statistics.median(times), 3),
            "p95": times[math.ceil(len(times) * 0.95) - 1],
        }
        if mode == "auto":
            summary["review"] = sum(i["review"] for i in items)
        if "expect" in samples[0]:
            summary.update(
                matches=len(items) - len(bad),
                misses=bad,
                normal_errors=sum(not i["match"] for i in normal),
                normal=len(normal),
            )
            if mode == "auto":
                changes = [
                    (x, y, r)
                    for x, y, r in zip(auto, review, sound, strict=True)
                    if not x["match"]
                ]
                modified = [y for _, y, r in changes if r["text"] != r["auto"]["text"]]
                summary.update(
                    recovered=sum(y["match"] for _, y, _ in changes),
                    modified=len(modified),
                    modified_recovered=sum(y["match"] for y in modified),
                )
        print(exam, mode, json.dumps(summary))
    print(
        "controls",
        [(r["id"], r["auto"]["task"]["status"]) for r in samples if r not in sound],
    )
    with (ev / f"{part}-{v}-{exam}.tsv").open("w") as f:
        print(
            "id",
            "kind",
            "expected",
            "audio",
            "text",
            "state",
            "auto_edits",
            "review_edits",
            "unsupported_auto",
            "unsupported_review",
            sep="\t",
            file=f,
        )
        for r, x, y in zip(sound, auto, review, strict=True):
            print(
                r["id"],
                r["kind"],
                x["expected"] or "NA",
                x["got"],
                y["got"],
                r["auto"].get("review", {}).get("state", x["status"]),
                x["edits"],
                y["edits"],
                x["unsupported"],
                y["unsupported"],
                sep="\t",
                file=f,
            )
