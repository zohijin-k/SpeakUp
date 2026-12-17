"""Actual local English ASR via the production HTTP handler. Mock account only."""

import json
import os
import subprocess
import sys
import tempfile
import wave
from contextlib import chdir
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from piper_tts import PiperVoice

os.environ.update(
    STT_PROVIDER="local",
    WHISPER_MODEL="base",
    WHISPER_DEVICE="cpu",
    WHISPER_COMPUTE_TYPE="int8",
    HF_HUB_OFFLINE="1",
)
sys.path.insert(0, str(Path("services/audio-pipeline/app").absolute()))
with chdir("services/audio-pipeline/app"):
    import main
voice = PiperVoice.load(".venv/lj.onnx")
examples = json.loads(Path(".venv/phase4-fixtures.json").read_text())
client = TestClient(main.app)
records = []
with (
    patch.object(main, "identity", return_value={"id": "A"}),
    tempfile.TemporaryDirectory() as tmp,
):
    for key, fixture in examples.items():
        text = fixture["text"]
        wav = Path(tmp) / "answer.wav"
        with wave.open(str(wav), "wb") as stream:
            voice.synthesize_wav(text, stream)
        webm = subprocess.check_output(
            [
                "ffmpeg",
                "-nostdin",
                "-loglevel",
                "error",
                "-i",
                wav,
                "-c:a",
                "libopus",
                "-f",
                "webm",
                "pipe:1",
            ]
        )
        response = client.post(
            "/api/english",
            data={"question": key, "owner": "A"},
            files={"audio": ("voice.webm", webm, "audio/webm")},
        )
        assert response.status_code == 200, response.status_code
        r = response.json()
        assert r["feedback"] is None and r["metrics"]["seconds"] > 0
        assert all(
            not c["quote"] or c["quote"] in r["text"] for c in r["task"]["checks"]
        )
        assert all(e["source"] in r["text"] for e in r["task"]["grammar"])
        records.append(
            {
                "id": key,
                "original": text,
                "recognized": r["text"],
                "confidence": r["confidence"],
                "uncertain": r["uncertain"],
                "wpm": r["wpm"],
                "status": r["task"]["status"],
                "coverage": r["task"]["coverage"],
                "grammar": r["task"]["grammar"],
                "checks": r["task"]["checks"],
                "reading": r["task"]["reading"],
            }
        )
        print(key, r["task"]["status"], r["task"]["coverage"], flush=True)
Path("artifacts/phase4/evidence/local.json").write_text(
    json.dumps(records, ensure_ascii=False, indent=2) + "\n"
)
print(
    "PASS",
    len(records),
    "synthetic recordings via local STT and production handler. No claim of human grading accuracy.",
)
