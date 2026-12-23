"""Disagreement, weak words and timing must still block a retry."""

import sys
from pathlib import Path
from contextlib import chdir
from unittest.mock import patch
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path("services/audio-pipeline/app").resolve()))
import stt
import english
import toeic

with chdir("services/audio-pipeline/app"), patch.object(stt, "STT"):
    import main
    import speech
client = TestClient(main.app)
speech.stt.provider = "local"
data = {"owner": "A", "question": "s5q5"}
files = {
    "audio": ("sample.webm", Path(".venv/q41/h00.webm").read_bytes(), "audio/webm")
}
metrics = {"volume": -20, "quiet": [], "seconds": 3, "pitch": 2, "emphasis": 3}


def result(text="I swim daily.", weak=0):
    return dict(
        full_text=text,
        segments=[
            dict(
                words=[
                    dict(
                        word=w,
                        start=i * 0.4,
                        end=i * 0.4 + 0.35,
                        prob=0.2 if i < weak else 0.95,
                    )
                    for i, w in enumerate(text.split())
                ]
            )
        ],
    )


def post():
    r = client.post("/api/english", data=data, files=files)
    assert r.status_code == 200, r.text
    return r.json()


with (
    patch.object(main, "identity", return_value={"id": "A"}),
    patch.object(english, "acoustic", return_value=metrics),
):
    original = result(weak=1)
    speech.stt.transcribe.return_value = original
    retry = speech.stt.recheck_english
    for other in (result("I never swim."), result(weak=1), result("I swim daily!")):
        retry.return_value = other
        r = post()
        assert r["task"]["status"] == "withheld" and r["text"] == original["full_text"]
    out_of_range = result()
    out_of_range["segments"][0]["words"][2]["end"] = 10
    retry.return_value = out_of_range
    assert post()["task"]["status"] == "withheld"
    retry.side_effect = RuntimeError("local decoder failure")
    assert post()["task"]["status"] == "withheld"
    retry.side_effect = None
    retry.return_value = result()
    r = post()
    assert r["task"]["status"] == "checked" and r["metrics"] == metrics
    sentence = "I swim at the pool every day."
    strong = result(sentence, weak=1)
    speech.stt.transcribe.return_value = strong
    speech.stt.has_english_verifier = True
    retry.reset_mock()
    retry.side_effect = [result(sentence)]
    assert post()["task"]["status"] == "checked"
    retry.assert_called_once()
    assert not retry.call_args.kwargs
    retry.reset_mock()
    retry.side_effect = [strong, result(sentence)]
    assert post()["task"]["status"] == "checked"
    assert retry.call_count == 2 and retry.call_args.kwargs == {"use_verifier": True}
    for available in (True, False):
        speech.stt.has_english_verifier = available
        retry.reset_mock()
        retry.side_effect = [strong] * (1 + int(available)) + [result("I never swim at the pool.")]
        rejected = post()
        assert rejected["text"] == sentence and rejected["task"]["status"] == "partial"
        assert rejected["uncertain"] == ["I"] and rejected["review"]["state"] == "localized"
        assert retry.call_count == 2 + int(available) and retry.call_args.kwargs["wide"]
    retry.side_effect = None
    retry.reset_mock()
    for raw in (result(weak=2), out_of_range, result("")):
        speech.stt.transcribe.return_value = raw
        assert post()["task"]["status"] == "withheld"
    speech.stt.transcribe.return_value = original
    metrics["volume"] = None
    assert post()["task"]["status"] == "withheld"
    retry.assert_not_called()
    edited = client.post(
        "/api/toeic/review", data={**data, "text": "They was exercising yesterday."}
    ).json()
    assert edited["active"] is None and "metrics" not in edited
    assert edited["corrected"] == "They were exercising yesterday."
    print(
        "PASS strict transcript agreement, all thresholds, timing, no speech, failed retry, separate edited text"
    )

for hour in ["10-0-0-AM", "10 0 0 a.m.", "10-0-0-A-M"]:
    text = "No, the session begins at " + hour + "."
    task = toeic.assess("s1q9", text, text, {}, [])
    assert task["coverage"] and all(c["quote"] in text for c in task["checks"])
for hour in ["10-0-0-PM", "10 0 0 p.m.", "10-3-0-A-M", "10 1 5 AM"]:
    text = "No, the session begins at " + hour + "."
    task = toeic.assess("s1q9", text, text, {}, [])
    assert not task["coverage"] and not task["spoken"], hour
print("PASS split minute digits, quoted evidence, AM/PM reversals and nonzero minutes")
