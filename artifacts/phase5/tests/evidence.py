"""Simulated provider responses and deterministic confidence controls."""

import sys
from unittest.mock import patch

sys.path.insert(0, "services/audio-pipeline/app")
import english
import opic


def check_requests():
    key = "op-work-06"
    dress = opic.BANK[key]["expected_communicative_tasks"][1]
    for statement in [
        "My cousin could wear a jacket to the party.",
        "My coworkers will wear uniforms.",
        "She may wear a dress.",
        "This is a uniform.",
    ]:
        with patch("english.semantic", side_effect=AssertionError):
            result = opic.assess(key, statement, statement, {}, [])
            assert not result["evidence"] and "질문과 요청" not in result["signals"]
    for question in [
        "Could I wear jeans to work",
        "Hello, can you tell me about the dress code",
        "I was wondering if a uniform is required.",
        "What should we wear",
        "A uniform?",
    ]:
        with patch("english.semantic", return_value={dress: question}):
            result = opic.assess(key, question, question, {}, [])
            assert result["evidence"] == {dress: question}, question


check_requests()
print("PASS statements with modal verbs, unpunctuated questions and indirect requests")

key = "op-park-02"
text = "I is in a park every Sunday."
tasks = opic.BANK[key]["expected_communicative_tasks"]


def assess(safe):
    return opic.assess(key, text, safe, {}, [])


with patch(
    "english.semantic",
    return_value={tasks[0]: text, tasks[1]: "I dance at the park.", "unknown": text},
):
    assert assess(text)["evidence"] == {tasks[0]: text}
with patch("english.semantic", return_value=None):
    failed = assess(text)
    assert failed["status"] == "failed" and failed["grammar"][0]["source"] == "I is"
with patch("english.semantic", return_value={tasks[0]: text}):
    assert assess(text)["status"] == "partial"
print(
    "PASS unrelated field, fabricated quote, preserved grammar on model failure, retry 1/1"
)
for prob in [0.2, None]:
    result = {
        "full_text": text,
        "segments": [{"words": [{"word": text, "start": 0, "end": 1, "prob": prob}]}],
    }
    with patch("english.semantic", side_effect=AssertionError):
        out = english.evaluate(
            key, result, {"volume": -22, "seconds": 2}, task=opic.assess
        )
        assert out["task"]["status"] == "withheld" and not out["task"]["grammar"]
        assert out["words"] and out["uncertain"]
print("PASS STT low or absent confidence withheld")
with patch("english.semantic", side_effect=AssertionError):
    for volume in [None, -20]:
        out = english.evaluate(
            key, {"full_text": ""}, {"volume": volume, "seconds": 10}, task=opic.assess
        )
        assert out["task"]["silent"] == (volume is None)
    assert assess("")["status"] == "withheld"
print("PASS signal absent vs undecoded")
with patch("english.httpx.post") as send:
    for fake in ['{"a": 99}', '{"a": true}', '{"a":"I made this up"}', "broken"]:
        send.return_value.raise_for_status.return_value.json.return_value = {
            "message": {"content": fake}
        }
        assert english.semantic("test", [text], [("a", "park")]) is None
print("PASS schema rejection and out-of-range indexes")
for s in [
    "If I were you, I would drive.",
    "I can play tennis.",
    "He said “I is” as an example.",
    "You and I are friends.",
    "It was very fun.",
    "I am going to a cafe.",
]:
    assert not opic.language(s)[0], s
for s in ["I can to read this.", "They was busy.", "I didn't ate dinner."]:
    assert opic.language(s)[0], s
assert opic.language("It was very fun.")[1]
print("PASS contrastive grammar and optional phrasing")
with patch("english.semantic", side_effect=AssertionError):
    stray = "The camera followed a whale for hours and then the whole crew went back to the harbor because the weather was getting worse."
    drop = opic.assess(
        "op-cafe-02",
        "Last night I watched a documentary about the ocean. " + stray,
        stray,
        {},
        [],
    )
    assert drop["status"] == "withheld" and not drop["evidence"]
print("PASS no unanchored semantic inference across omitted context")
with patch("english.semantic", side_effect=AssertionError):
    for s in [
        "There was a heavy storm yesterday. Now the bridge is closed.",
        "My fruit salad has a lot of fresh mangoes.",
    ]:
        assert not opic.assess("op-music-08", s, s, {}, [])["evidence"]
print("PASS unrelated situation withheld")
for q in opic.BANK.values():
    assert len(opic.cues(q, "can")) == 2
s = "How much is it per hour?"
with patch("english.semantic", return_value={"자전거 대여료 질문": s, "헬멧 질문": s}):
    result = opic.assess("op-bike-06", s, s, {}, [])
    assert result["evidence"] == {"자전거 대여료 질문": s}
print("PASS independent question facets on a real but misattributed quote")
# The learner's own example in the Phase 5 request.
story = "I went to Jeju with my friends last summer. It was very fun."
with patch("english.semantic", return_value={}):
    review = opic.assess("op-local-03", story, story, {}, [])
    assert not review["grammar"]
    assert review["style"][0]["sentence"] == "It was very fun."
    assert review["style"][0]["replacement"] == "It was a lot of fun"
print("PASS supplied Jeju example, preserve experience, optional style only")
for k, source, label in [
    ("op-park-02", "My laptop needs a new battery.", "반복하는 활동"),
    ("op-bike-02", "Once or twice a week.", "준비 운동"),
]:
    with patch("english.semantic", return_value={label: source}):
        assert not opic.assess(k, source, source, {}, [])["evidence"]
print("PASS unrelated routine and frequency without activity")
for k, source, label in [
    (
        "op-park-02",
        "The warranty on this washing machine runs out in July.",
        "반복하는 활동",
    ),
    ("op-shopping-08", "I no longer have the receipt.", "영수증 없는 불량품"),
]:
    with patch("english.semantic", return_value={label: source}):
        assert not opic.assess(k, source, source, {}, [])["evidence"]
print("PASS ambiguous verbs and incomplete problem evidence")
