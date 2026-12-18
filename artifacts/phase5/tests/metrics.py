"""Score predeclared labels separately from the existence of a literal source."""

import json
import statistics
from collections import Counter
from pathlib import Path

target = {
    "did not saw": "did not see",
    "They was": "They were",
    "I is": "I am",
    "didn't went": "didn't go",
    "can to play": "can play",
    "I goes": "I go",
    "did not ate": "did not eat",
}


def stats(rows):
    count = Counter(r["status"] for r in rows)
    corrections, missing_quotes, mismatch, extra = 0, 0, [], []
    exact_edits = correct_sentences = false_alarm = 0
    for row in rows:
        if row["expected"] != row["got"]:
            mismatch.append(row["case"])
        if set(row["got"]) - set(row["expected"]):
            extra.append(row["case"])
        missing_quotes += sum(v not in row["text"] for v in row["evidence"].values())
        if not row["edit"]:
            correct_sentences += 1
            false_alarm += int(bool(row["grammar"]))
        for g in row["grammar"]:
            corrections += 1
            exact_edits += int(
                g["source"] == row["edit"]
                and g["replacement"] == target.get(g["source"])
            )
            missing_quotes += int(
                g["source"] not in row["text"] or g["sentence"] not in row["text"]
            )
    times = [x["seconds"] for x in rows]
    print(
        json.dumps(
            {
                "n": len(rows),
                "tasks": dict(count),
                "exact_task_sets": len(rows) - len(mismatch),
                "mismatched_cases": mismatch,
                "unexpected_task_cases": extra,
                "absent_quotes": missing_quotes,
                "correct_edits": exact_edits,
                "suggested_edits": corrections,
                "reference_edits": len(rows) - correct_sentences,
                "false_alarm": false_alarm,
                "clean": correct_sentences,
                "mean_seconds": round(statistics.mean(times), 2),
                "median_seconds": statistics.median(times),
                "max_seconds": max(times),
            },
            ensure_ascii=False,
        )
    )


for name, n in [
    ("quality-before", 15),
    ("quality-intermediate", 25),
    ("quality-anchors", 30),
    ("quality-facets", 35),
    ("quality", 35),
    ("holdout-frozen", 15),
    ("holdout", 15),
]:
    data = [
        json.loads(line)
        for line in Path("artifacts/phase5/evidence", name + ".log")
        .read_text()
        .splitlines()
        if line.startswith("{")
    ]
    for mode in ("audio", "confirmed"):
        items = [r for r in data if r["mode"] == mode]
        assert len(items) == n
        print(name, mode)
        stats(items)
        if name == "quality":
            print("last five (development)", mode)
            stats(items[-5:])
