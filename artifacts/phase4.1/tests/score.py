"""Score only. These reference phrases are never supplied to a decoder or the app."""

import json
import re
import math
import statistics
import sys
import csv
from pathlib import Path
from collections import Counter

root = Path("artifacts/phase4.1")
out = root / "evidence"
historical = json.loads(Path("artifacts/phase4/evidence/local.json").read_text())
# Key content units in reference order. A unit requires a contiguous match.
keys = """riverside library|saturday|musical instruments
vancouver|east end|ten minutes
florist|apron|bouquet
two players|chess|park
train|thirty minutes
bus|school|yesterday
cheaper fares|saves money
may 12|harbor hall
solar power|10 am|not 11 am
clean transport|1 pm|energy storage|3 pm
parks|trees|family
sunday|city hall|noon
inspection|thursday|north wing
mechanic|glasses|bike
presenter|graph|laptop
soup|every day
mother|years ago
own dish|cooking
june 18|lake studio
portrait lighting|11 am|not 9 am
street photography|2 pm|photo editing|4 pm
class|coding|last year
science museum|photography|terrace
rain|tunnel|bridge
worker|parcel|shelves
two men|boat|life jackets
laptop|every day
boss|ten minutes
camera off|privacy
july 21|pine hotel
garden tour|9 am|not 10 am
boat ride|1 pm|cooking class|5 pm
disagree|phone|books
garden restaurant|mondays|telephone number
neighborhood|maple park|gloves
baker|tray|oven
lady|puppy|beach
novels|daily
home|evening
electronic book|saves space
august 14|cedar center
safety training|11 am|not 8 am
office tour|1 pm|benefits review|2 pm
durability|chair|broke
swimming|friday|eight
competition|recycled materials|lobby
workers|leaves|brooms
host|mic|headphones
run|every day
park|ten minutes
alone|saves time
october 16|hill park
clay workshop|10 am|not 11 am
dance show|2 pm|jazz concert|5 pm
flexible hours|families|son
swim|daily
mystery novels|twice
bike|twenty minutes
tablet|twice
running alone|pace
rice|eggs|morning
uncle|last year|restaurant
didn't|airport|bus
night|book club
video|focus|camera
flowers|counter|apron
harbor hall|twelfth of may
flexible hours|traffic|rush hour
because
-""".splitlines()
ids = [x["id"] for x in historical] + [f"h{i:02}" for i in range(15)]
assert len(keys) == len(ids)
units = dict(zip(ids, keys))
numbers = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split()


def norm(t):
    t = t.lower().replace("’", "'")
    # Month context only. Preserve ordinals in all other phrases.
    month = r"(?:january|february|march|april|may|june|july|august|september|october|november|december)"
    for ordinal, n in (
        ("twelfth", 12),
        ("fourteenth", 14),
        ("sixteenth", 16),
        ("eighteenth", 18),
        ("twenty[ -]first", 21),
    ):
        t = re.sub(rf"\b{ordinal}(?= of {month}\b)", str(n), t)
        t = re.sub(rf"\b({month}) (?:the )?{ordinal}\b", rf"\g<1> {n}", t)
    t = re.sub(r"\b(\d{1,2})(?:[:.]00|00)\s*([ap])\.?m\b", r"\1 \2m", t)
    t = re.sub(r"\b(\d+)(?:th|st|rd|nd)\b", r"\1", t)
    t = re.sub(r"\b([ap])\.m\.", r"\1m", t)
    return [
        "thirty"
        if w == "30"
        else numbers[int(w)]
        if w.isdigit() and int(w) < len(numbers)
        else w
        for w in re.findall(r"[a-z0-9]+(?:'[a-z]+)?", t)
    ]


def align(a, b):
    # Unit-cost Levenshtein. Prefer diagonal moves on ties.
    dp = [[i + j for j in range(len(b) + 1)] for i in range(len(a) + 1)]
    for i, x in enumerate(a, 1):
        for j, y in enumerate(b, 1):
            dp[i][j] = min(
                dp[i - 1][j - 1] + (x != y), dp[i - 1][j] + 1, dp[i][j - 1] + 1
            )
    i, j = len(a), len(b)
    deleted = set()
    errors = Counter()
    while i or j:
        if i and j and dp[i][j] == dp[i - 1][j - 1] + (a[i - 1] != b[j - 1]):
            if a[i - 1] != b[j - 1]:
                errors["sub"] += 1
            i -= 1
            j -= 1
        elif i and dp[i][j] == dp[i - 1][j] + 1:
            deleted.add(i - 1)
            i -= 1
            errors["del"] += 1
        else:
            j -= 1
            errors["ins"] += 1
    return errors, deleted


def score(r):
    k = r["id"]
    a, b = norm(r["ref"]), norm(r["text"])
    errors, deleted = align(a, b)
    count = Counter(words=len(a), cases=1, **errors)
    count[r["status"]] += 1
    offset = 0
    for sentence in re.split(r"(?<=[.!?])\s+", r["ref"]):
        size = len(norm(sentence))
        if size:
            count["sentences"] += 1
            count["lost"] += set(range(offset, offset + size)) <= deleted
        offset += size
    assert offset == len(a)
    missing = []
    for phrase in units[k].split("|"):
        if phrase == "-":
            continue
        target = " " + " ".join(norm(phrase)) + " "
        assert target in " " + " ".join(a) + " ", (k, target)
        count["units"] += 1
        if target in " " + " ".join(b) + " ":
            count["hits"] += 1
        else:
            missing.append(phrase)
    count["all_keys"] += not missing and bool(a)
    valid = k not in ("h13", "h14")
    count["valid"] += valid
    count["full_valid"] += valid and r["status"] == "checked"
    count["pass_valid"] += valid and r["status"] == "checked" and not missing
    count["coverage"] += r["coverage"] is True
    if r["status"] != "checked":
        count["proper" if not valid else "exact_hold" if a == b else "diff_hold"] += 1
    if r["grammar"]:
        count["edits"] += len(r["grammar"])
    return count, missing


def summary(rows):
    c = sum((score(r)[0] for r in rows), Counter())
    ts = sorted(r["s"] for r in rows if "s" in r)
    if ts:
        c.update(
            dict(
                p50=round(statistics.median(ts), 3),
                p95=ts[math.ceil(len(ts) * 0.95) - 1],
                peak=max(r["rssMiB"] for r in rows),
            )
        )
    c["wer"] = round(
        100 * sum(c[x] for x in ["sub", "del", "ins"]) / max(1, c["words"]), 2
    )
    c["key_pct"] = round(100 * c["hits"] / max(1, c["units"]), 2)
    return dict(c)


if __name__ == "__main__":
    old = [dict(x, ref=x["original"], text=x["recognized"]) for x in historical]
    stats = {"historical": summary(old)}
    hashes = {}
    for name in sys.argv[1:]:
        rows = list(map(json.loads, (out / (name + ".jsonl")).read_text().splitlines()))
        assert [r["id"] for r in rows] == ids
        with (out / (name + "-score.csv")).open("w") as f:
            w = csv.writer(f, lineterminator="\n")
            w.writerow(
                ["id", "status", "words", "sub", "del", "ins", "lost", "missing units"]
            )
            for r in rows:
                assert hashes.setdefault(r["id"], r["sha"]) == r["sha"]
                c, m = score(r)
                w.writerow(
                    [
                        r["id"],
                        r["status"],
                        *[c[x] for x in ("words", "sub", "del", "ins", "lost")],
                        "|".join(m),
                    ]
                )
        stats[name] = {
            g: summary([r for r in rows if r["group"] == g])
            for g in sorted({r["group"] for r in rows})
        }
        stats[name].update(total=summary(rows), fresh=summary(rows[55:]))
        print(name, stats[name]["total"])
    (out / "scores.json").write_text(json.dumps(stats, indent=2) + "\n")
    # Classify by observed differences, not by presumed microphone faults.
    with (root / "cases.md").open("w") as f:
        print(
            "# Phase 4 기록 55건\n\n문항 | 상태 | 전사 비교 | 주원인 | 재검토 | 낮은 확률 단어 | 누락 핵심 표현\n---|---|---|---|---|---|---",
            file=f,
        )
        for r in old:
            c, m = score(r)
            k = r["id"]
            diff = sum(c[x] for x in ("sub", "del", "ins"))
            reason = (
                "—"
                if r["status"] == "checked"
                else "STT 인식 오류"
                if diff
                else "분석 근거 부족"
            )
            verdict = (
                "—"
                if r["status"] == "checked"
                else "과보류 후보"
                if not diff
                else "전사 확인"
            )
            print(
                k,
                r["status"],
                str(diff) + " / " + str(c["words"]),
                reason,
                verdict,
                ", ".join(r["uncertain"]) or "—",
                ", ".join(m) or "—",
                sep=" | ",
                file=f,
            )
