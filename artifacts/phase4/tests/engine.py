"""Deterministic tests with hand-written transcripts. Never opens a device."""

import json
import sys
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, "services/audio-pipeline/app")
import english
import toeic
from toeic_bank import BANK, SCHEDULES, narration

PHOTOS = [
    "A florist wearing an apron is arranging a bouquet on the counter.",
    "Two players are playing chess at a table in the park.",
    "A mechanic with glasses is fixing a bike in a workshop.",
    "The presenter is pointing to a graph in an office. I see a laptop.",
    "A worker is carrying a parcel between shelves.",
    "Two men in life jackets are rowing a boat on the water.",
    "A baker is holding a tray next to an oven.",
    "A lady is walking a puppy on the beach. I see a leash.",
    "Two workers are sweeping leaves outside with brooms.",
    "The host is talking into a mic at his desk. He is wearing headphones.",
]
ANSWERS = [
    [
        "I take a train for thirty minutes.",
        "I rode the bus to school yesterday.",
        "I prefer cheaper fares because it saves money.",
        "I think cities should invest in parks because trees help us relax. For example, my family walks there.",
    ],
    [
        "I make soup every day.",
        "My mother taught me to cook years ago.",
        "I like my own dish because I enjoy cooking.",
        "I would take a class because it helps me learn. For instance, I studied coding last year.",
    ],
    [
        "I use my laptop every day for meetings.",
        "My last call with my boss lasted ten minutes.",
        "I would turn my camera off because I want privacy.",
        "I disagree because I use my phone to study. For example, I read books during lunch.",
    ],
    [
        "I read novels daily.",
        "I read at home in the evening.",
        "I choose an electronic book because it saves space.",
        "I think durability matters because I need a sturdy chair. For example, my last chair broke.",
    ],
    [
        "I run every day.",
        "I ran in the park for ten minutes.",
        "I prefer exercising alone because it saves time.",
        "I support flexible hours because they help families. For example, my friend can pick up her son.",
    ],
]


def sample(key, text, weak=-1, seconds=15):
    words = [
        {
            "word": t,
            "start": i * 0.16,
            "end": i * 0.16 + 0.15,
            "prob": 0.95 if i != weak else 0.2,
        }
        for i, t in enumerate(text.split())
    ]
    metrics = {
        "seconds": seconds,
        "volume": -20,
        "emphasis": 3,
        "pitch": 4,
        "quiet": [],
    }
    with patch.object(
        english, "language", side_effect=AssertionError("live language coaching")
    ):
        return english.evaluate(
            key,
            {"full_text": text, "segments": [{"words": words}]},
            metrics,
            "A",
            task=toeic.assess,
        )


def check(key, text):
    return sample(key, text)["task"]


def cover(key, text):
    return check(key, text)["coverage"]


def answer(q):
    n = q["number"]
    i = q["set"] - 1
    if n <= 2:
        return q["prompt"]
    if n <= 4:
        return PHOTOS[2 * i + n - 3]
    if n <= 7:
        return ANSWERS[i][n - 5]
    if n == 11:
        return ANSWERS[i][-1]
    _title, date, venue, rows, wrong = SCHEDULES[i]
    if n == 8:
        return f"It will be held on {date} at {venue}."
    if n == 9:
        return f"No, {rows[1][1]} starts at {rows[1][0]}, not {wrong}."
    return "There are two events. " + " ".join(
        f"{name} starts at {time}." for time, name in rows[2:]
    )


out = {}
assert len(BANK) == 55 and len(set(narration())) == 50
assets = Path("apps/web/public/toeic")
assert {f.name for f in assets.glob("*.mp3")} == {x for x, _ in narration()}
assert len({item["image"] for item in BANK.values() if item.get("image")}) == 10
assert len({(item["prompt"], item.get("image")) for item in BANK.values()}) == 55
for key, q in BANK.items():
    n = q["number"]
    assert q["prepare"] == (3 if 5 <= n <= 10 else 45)
    assert q["seconds"] == [45, 45, 30, 30, 15, 15, 30, 15, 15, 30, 60][n - 1]
    assert q["plays"] == (2 if n == 10 else int(n >= 5))
    assert q["preview"] == (45 if n == 8 else 0)
    for field in ("image", "audio", "direction", "intro"):
        if q.get(field):
            assert (assets / q[field]).stat().st_size > 1000
    a = answer(q)
    r = sample(key, a, seconds=q["seconds"])
    out[key] = r
    task = r["task"]
    assert task["coverage"] and not task["grammar"], (key, a, task)
    for check_item in task["checks"]:
        assert check_item["quote"] in a
    assert not cover(key, "I ate an orange.")
    weak = sample(key, a, 0)["task"]
    assert weak["coverage"] is None and weak["status"] != "checked"
    assert check(key, "")["status"] == "withheld"
    print(key, "matched", len(task["checks"]), "cues", a)
    if n == 8:
        assert not cover(
            key, "Not on " + q["sheet"]["date"] + " at " + q["sheet"]["venue"]
        )
        assert not cover(key, q["sheet"]["date"] + " at another hotel")
    if n == 9:
        expected = q["sheet"]["rows"][1][0]
        for bad in [
            a.replace(" AM", " PM"),
            a.replace(":00", ":30"),
            "No, it is not at " + expected,
            "Yes, at " + expected,
            "No, at " + expected + " or 7 AM.",
        ]:
            assert not cover(key, bad), bad
    if n == 10:
        (t1, n1), (t2, n2) = q["sheet"]["rows"][2:]
        for bad in [
            f"{n1} at {t2} and {n2} at {t1}",
            f"{n1} at {t1}",
            f"Not {n1} at {t1}, {n2} at {t2}",
            a.replace(" PM", " AM"),
        ]:
            assert not cover(key, bad), bad
        assert cover(key, f"At {t1}, {n1}. At {t2}, {n2}.")
    if n <= 2:
        assert not check(key, " ".join(a.split()[:-4]))["reading"]["end"]
print(
    "PASS 55 complete, 55 unrelated, 55 low confidence, 55 empty, 55 invalid schedule responses, 5 time-first answers"
)
assert not toeic.reading("eight or ten", "8 or 10")["changes"]
assert cover("s2q9", "No, portrait lighting starts at 1100AM, not 900AM.")
assert not cover("s1q9", "It starts at ten in the evening.")
assert not cover("s2q9", "No, it starts at 1130AM.")
assert cover("s1q8", "It is at Harbor Hall on May twelfth.")
assert cover("s1q9", "Actually, it begins at ten in the morning.")
assert not cover("s1q9", "It starts at ten thirty.")
assert cover(
    "s2q10",
    "There are two events. Street photography starts at 2.00pm. Photo, editing starts at 4.00pm",
)
assert not cover(
    "s2q10", "Street photography starts at 2.30pm. Photo editing starts at 4.00pm"
)
assert not cover(
    "s1q10", "Clean Transport is at one thirty and Energy Storage is at three."
)
assert cover(
    "s1q10", "Clean Transport starts at one and Energy Storage starts at three."
)
assert not cover("s1q3", "A woman is not arranging flowers on the table in an apron.")
assert not cover("s1q3", "A woman has an apron. A dog is holding flowers on the table.")
assert not cover("s1q11", "I agree with you.")
assert cover("s1q11", ANSWERS[0][-1].replace("should", "should not"))
changes = toeic.reading(
    "The bus goes to school today.", "My bus really goes to school."
)["changes"]
assert all(any(kind in e for e in changes) for kind in ("누락", "추가", "대체"))
assert (
    check("s1q11", "I do not agree. I didn't went to school.")["spoken"]
    == "I don't agree. I didn't go to school."
)
assert (
    check("s1q11", "I am agree. He have a job.")["corrected"]
    == "I agree. He has a job."
)
for case in [
    "Did he have a job?",
    "I did what I can to help.",
    "My sister and I are here.",
    "Yes, I am.",
]:
    assert check("s1q11", case)["spoken"] == case
style = check("s1q11", "In my opinion I think the parks are very very clean.")
assert not style["grammar"] and len(style["style"]) == 2
partial = sample("s1q11", "I is ready. I think parks are important.", 1)["task"]
assert (
    partial["status"] == "partial"
    and not partial["grammar"]
    and "ready" not in partial["spoken"]
)
print(
    "PASS ordered times, minute precision, photo synonyms/negations, neutral stance, reading diffs, correction safety and optional style"
)
Path(".venv/phase4-fixtures.json").write_text(json.dumps(out))
