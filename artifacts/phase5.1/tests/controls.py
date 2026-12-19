"""Fault injection. These are not model measurements."""

import sys
from unittest.mock import patch

sys.path.insert(0, "services/audio-pipeline/app")
import english
import opic
import toeic


def fixture(text, weak=()):
    words = [
        {
            "word": w,
            "start": i / 4,
            "end": i / 4 + 0.2,
            "prob": 0.32 if i in weak else 0.94,
        }
        for i, w in enumerate(text.split())
    ]
    return {"full_text": text, "segments": [{"words": words}]}


def run(q, text, weak=(), vol=-20, override=None, alternate=None):
    return english.evaluate(
        q,
        override or fixture(text, weak),
        {"volume": vol, "seconds": 10},
        task=opic.assess if q.startswith("op-") else toeic.assess,
        recheck=alternate,
    )


q = "op-bike-06"
asks = opic.BANK[q]["expected_communicative_tasks"]
s = "Can you tell me the rental fee? Does it include a helmet?"


def force_all(prompt, sentences, options):
    # A deliberately unreliable selector that tries to award every facet.
    return {
        k: sentences[min(i, len(sentences) - 1)] for i, (k, _) in enumerate(options)
    }


with patch("english.semantic", side_effect=force_all):
    r = run(q, s, (4,))
    assert r["task"]["status"] == "partial" and len(r["task"]["evidence"]) == 2
    assert r["review"]["regions"] == [{"word": "the", "start": 1.0, "end": 1.2}]
    r = run(q, s, (11,))
    assert set(r["task"]["evidence"]) == {asks[0]}
    assert r["review"]["regions"][0]["word"] == "helmet?"
    assert not run("op-shopping-07", "Could you rep this for me please?")["task"][
        "evidence"
    ]
    r = run(q, s, (4,), alternate=lambda: fixture(s))
    assert r["review"]["state"] == "agreed" and r["task"]["status"] == "complete"
    r = run(q, s, (11,), alternate=lambda: fixture(s.replace("helmet", "lock")))
    assert set(r["task"]["evidence"]) == {asks[0]}
print(
    "PASS weak article, key noun, identical re-decode, disagreement and unsupported role"
)
with patch("english.semantic", side_effect=AssertionError):
    assert (
        run("op-music-08", "We never booked the room.", (1,))["task"]["status"]
        == "withheld"
    )
    assert run(q, "")["review"]["state"] == "undecoded"
    assert run(q, "", vol=None)["task"]["silent"]
    assert run(q, s, vol=-42)["review"]["state"] == "poor"
    bad = fixture(s)
    bad["segments"][0]["words"][3]["end"] = 99
    assert run(q, s, override=bad)["review"]["state"] == "unaligned"
    bad = fixture(s)
    bad["full_text"] = "A new transcript."
    assert run(q, s, override=bad)["review"]["state"] == "unaligned"
print(
    "PASS polarity veto, silence vs undecoded, poor level, invalid timing and alignment"
)
r = run("s1q5", "I ride a train for forty minutes. They was late.", (2,))
assert r["task"]["coverage"] is None and r["task"]["grammar"][0]["source"] == "They was"
assert "교통수단" in [x["label"] for x in r["task"]["checks"]]
assert not r["task"]["spoken"]
r = run("s1q5", "They was on a train for forty minutes.", (1,))
assert not r["task"]["grammar"] and r["task"]["checks"]
for q, s, i in [
    ("s1q9", "No, it starts at ten AM.", 4),
    ("s1q8", "It is on May twelve at Harbor Hall.", 6),
]:
    r = run(q, s, (i,))["task"]
    assert not r["checks"] and r["coverage"] is None
print(
    "PASS independent task and grammar evidence, no full recommendation, weak time and venue blocked"
)
for q, s in [
    ("s1q3", "A woman in an apron is holding a bag near flowers on the counter."),
    ("s1q9", "Solar Power starts at approximately ten."),
    (
        "s4q11",
        "I think we should have tacos because I like them. For example, last year I ate tacos every Friday.",
    ),
]:
    assert not toeic.assess(q, s, s, {}, [])["coverage"]
for q, s in [
    ("s2q3", "A man with glasses is adjusting a tyre in the workshop."),
    (
        "s1q11",
        "In my view cities need parks since kids need room. For instance, our children play there every day.",
    ),
]:
    assert toeic.assess(q, s, s, {}, [])["coverage"]
for s in [
    "He read a book yesterday.",
    "It cost a lot last year.",
    "I hope she works nearby.",
    "Does he work from home?",
    "We recommend that he work from home.",
    "They demanded that she study law.",
    "I said 'he work' as an example.",
    "I did all I could to meet them.",
    "My sister and I are close.",
]:
    assert not toeic.corrections(s)[0], s
s = "I usually buy things and stuff."
t = toeic.assess("s1q7", s, s, {}, [])
assert t["clarity"] and not t["grammar"] and not t["style"]
assert not opic.language("It was very fun.")[0] and opic.language("It was very fun.")[1]
print(
    "PASS picture relationships, ambiguous schedules, topic, valid paraphrases, grammatical controls, clarity and style"
)
s = "Could you rep this for me please?"
with patch("english.semantic", return_value={}):
    r = run("op-shopping-07", s, (2,), alternate=lambda: fixture(s))
    assert r["task"]["status"] == "withheld"
    assert (
        r["review"]["state"] == "repeated"
        and r["review"]["regions"][0]["word"] == "rep"
    )
print("PASS two identical decodes without evidence retain original weak word and time")
