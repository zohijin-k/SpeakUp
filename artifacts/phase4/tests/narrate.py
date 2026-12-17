"""Render original prompts offline. No playback or device access."""

import subprocess
import sys
import tempfile
import wave
from pathlib import Path

from piper_tts import PiperVoice

sys.path.insert(0, "services/audio-pipeline/app")
from toeic_bank import narration

voice = PiperVoice.load(".venv/lj.onnx")
with tempfile.TemporaryDirectory() as root:
    source = Path(root) / "voice.wav"
    for name, text in narration():
        with wave.open(str(source), "wb") as out:
            voice.synthesize_wav(text, out)
        target = Path("apps/web/public/toeic") / name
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
