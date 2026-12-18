"""Render original prompts offline. No playback or device access."""

import subprocess
import sys
import tempfile
import wave
from pathlib import Path

from piper_tts import PiperVoice

sys.path.insert(0, "services/audio-pipeline/app")
from english import QUESTIONS

voice = PiperVoice.load(".venv/lj.onnx")
with tempfile.TemporaryDirectory() as root:
    source = Path(root) / "voice.wav"
    for key, (exam, _, text, *rest) in QUESTIONS.items():
        if exam != "opic":
            continue
        name = key + ".mp3"
        with wave.open(str(source), "wb") as out:
            voice.synthesize_wav(text, out)
        target = Path("apps/web/public/opic") / name
        subprocess.run(
            [
                ".venv/bin/ffmpeg",
                "-nostdin",
                "-loglevel",
                "error",
                "-y",
                "-i",
                source,
                "-codec:a",
                "libmp3lame",
                "-b:a",
                "80k",
                target,
            ],
            check=True,
        )
        print(name, target.stat().st_size, flush=True)
