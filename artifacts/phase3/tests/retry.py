"""Authenticated API fault tests. Mock only identity, Whisper and Ollama transport."""

import sys
from contextlib import chdir
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path("services/audio-pipeline/app").absolute()))
import stt
import english

with chdir("services/audio-pipeline/app"), patch.object(stt, "STT"):
    import main
    import speech

speech.stt.provider = "local"
client = TestClient(main.app)
url = "/api/english"
data = {"question": "office", "owner": "A"}
audio = {"audio": ("a.webm", b"test", "audio/webm")}
assert client.post(url, data=data, files=audio).status_code == 401
with patch.object(main, "identity", return_value={"id": "A"}):
    assert client.post(url, data=dict(data, owner="B"), files=audio).status_code == 403
    assert (
        client.post(url, data=dict(data, question="unknown"), files=audio).status_code
        == 422
    )
    speech.stt.provider = "jeonbuk"
    assert client.post(url, data=data, files=audio).status_code == 503
    speech.stt.provider = "local"
    print("PASS signed in only, owner mismatch, unknown question and paid STT blocked")
    words = [
        dict(word=t, start=i * 0.3, end=i * 0.3 + 0.2, prob=0.96)
        for i, t in enumerate("I think we should work from home.".split())
    ]
    speech.stt.transcribe.return_value = {
        "segments": [{"words": words}],
        "full_text": "I think we should work from home.",
    }
    audio = {
        "audio": ("a.webm", Path(".venv/phase2-voice.webm").read_bytes(), "audio/webm")
    }
    with (
        patch.object(english, "semantic", return_value=None),
        patch.object(english, "acoustic", return_value={"volume": -15, "seconds": 10}),
    ):
        response = client.post(url, data=data, files=audio)
        assert response.status_code == 200, response.text
        r = response.json()
        assert r["feedback"]["status"] == "failed" and r["wpm"] == 42
        retry = dict(question="office", **r["feedback"]["retry"])
        assert client.post(url + "/retry", data=retry).status_code == 503
        for edited in [
            {"question": "team"},
            {"text": "I think I should drive."},
            {"token": "wrong"},
        ]:
            assert (
                client.post(url + "/retry", data={**retry, **edited}).status_code == 403
            )
        with patch.object(main, "identity", return_value={"id": "B"}):
            assert client.post(url + "/retry", data=retry).status_code == 403
    with patch.object(english, "semantic", return_value={"의견": retry["text"]}):
        result = client.post(url + "/retry", data=retry).json()
        assert result["status"] == "complete" and result["ai"]["의견"] == r["text"]
        speech.stt.transcribe.assert_called_once()
        assert speech.stt.transcribe.call_args.kwargs == dict(language="en")
        print(
            "PASS model failure retains observations, signed retry, tamper and account rejection, STT calls = 1"
        )
