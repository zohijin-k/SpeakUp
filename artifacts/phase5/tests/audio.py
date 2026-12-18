"""Decode each prompt to a pipe only. No playback or microphone."""

import hashlib
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, "services/audio-pipeline/app")
from opic_bank import BANK

bank = json.loads(Path("artifacts/phase5/QUESTION_BANK.json").read_text())
assert bank == list(BANK.values())
seen = set()
for q in bank:
    path = Path("apps/web/public" + q["audio_asset"])
    raw = subprocess.check_output(
        [
            ".venv/bin/ffmpeg",
            "-nostdin",
            "-loglevel",
            "error",
            "-i",
            path,
            "-ac",
            "1",
            "-ar",
            "16000",
            "-f",
            "s16le",
            "pipe:1",
        ]
    )
    samples = np.frombuffer(raw, dtype="<i2").astype(float) / 32768
    duration = len(samples) / 16000
    rms = np.sqrt(np.mean(samples**2))
    digest = hashlib.sha256(raw).hexdigest()
    assert digest not in seen and 1 < duration < 40 and rms > 0.001
    seen.add(digest)
    print(path.name, round(duration, 2), round(rms, 4), digest)
print("PASS", len(seen), "unique decoded prompts")
