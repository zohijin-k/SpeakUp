"""Optional silent local re-render of prompts flagged by the transcription audit."""

import re
import subprocess
import sys
import tempfile
import wave
from difflib import SequenceMatcher
from pathlib import Path

from piper_tts import PiperVoice, SynthesisConfig

sys.path.insert(0, "services/audio-pipeline/app")
from stt import STT
from toeic_bank import narration

voice = PiperVoice.load(".venv/lj.onnx")
model = STT("base", device="cpu", compute_type="int8")


def words(text):
    text = text.lower().replace("a.m.", "am").replace("eight am", "8 am")
    return re.findall("[a-z0-9]+", text)


def check(path, text):
    transcript = model.transcribe(str(path), language="en")["full_text"]
    return SequenceMatcher(None, words(text), words(transcript)).ratio(), transcript


with tempfile.TemporaryDirectory() as root:
    source = Path(root) / "voice.wav"
    candidate = Path(root) / "variant.mp3"
    for name, text in narration():
        if name.startswith("part-") or (len(sys.argv) > 1 and name not in sys.argv[1:]):
            continue
        target = Path("apps/web/public/toeic") / name
        best, before = check(target, text)
        if best == 1:
            continue
        after = before
        for rate in [1.1, 1.19, 1.06, 1.15, 1.21, 1.23, 1.04, 1.16, 1.08, 1.25]:
            with wave.open(str(source), "wb") as out:
                voice.synthesize_wav(text, out, SynthesisConfig(length_scale=rate))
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
                    candidate,
                ],
                check=True,
            )
            score, new = check(candidate, text)
            if score > best:
                best, after = score, new
                target.write_bytes(candidate.read_bytes())
            if best == 1:
                break
        print(name, before, "=>", after, flush=True)
