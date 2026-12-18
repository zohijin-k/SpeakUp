import re
import subprocess
import uuid
from pathlib import Path

import httpx

c = httpx.Client(base_url="http://127.0.0.1:18001/", trust_env=False, timeout=150)
uid = (
    c.post(
        "api/auth/signup",
        json={"email": f"{uuid.uuid4()}@example.test", "password": str(uuid.uuid4())},
    )
    .raise_for_status()
    .json()["user"]["id"]
)
for lang, src, pattern in [
    ("ko", "artifacts/baseline-verification/evidence/K.wav", "[가-힣]"),
    ("en", ".venv/phase3.wav", "[a-z]"),
]:
    r = (
        c.post(
            "transcribe",
            data={"language": lang},
            files={"audio": ("test.wav", Path(src).read_bytes())},
        )
        .raise_for_status()
        .json()
    )
    assert re.search(pattern, r["full_text"])
    print("PASS", lang, round(r["server_elapsed_s"], 2), len(r["full_text"]))
for seconds in [4, 660]:
    silence = subprocess.check_output(
        [
            ".venv/bin/ffmpeg",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "anullsrc=sample_rate=16000:channel_layout=mono",
            "-t",
            str(seconds),
            "-c:a",
            "libopus",
            "-f",
            "webm",
            "pipe:1",
        ]
    )
    r = (
        c.post(
            "api/english",
            data={"owner": uid, "question": "op-home-01"},
            files={"audio": ("test.webm", silence)},
        )
        .raise_for_status()
        .json()
    )
    assert (
        r["task"]["silent"]
        and not r["text"]
        and abs(r["metrics"]["seconds"] - seconds) < 1
    )
    print("PASS silent seconds", r["metrics"]["seconds"])
