"""Silent synthesis. Freeze WebM bytes for paired measurements."""

import subprocess
import sys
import wave
from pathlib import Path

from piper_tts import PiperVoice

root = Path(__file__).resolve().parents[1]
voice = PiperVoice.load(".venv/lj.onnx")
name = sys.argv[1]
folder = root / "evidence" / name
folder.mkdir(exist_ok=True)
for row in (root / "tests" / (name + ".tsv")).read_text().splitlines()[1:]:
    key, text, *fields = row.split("\t")
    out = folder / (key + ".webm")
    if out.exists():
        continue
    wav = Path(".venv/q51/in.wav")
    with wave.open(str(wav), "wb") as w:
        w.setparams((1, 2, 22050, 0, "NONE", ""))
        if not text:
            w.writeframes(bytes(22050 * 2 * 4))
        else:
            for chunk in voice.synthesize(text):
                w.writeframes(chunk.audio_int16_bytes)
    effect = {
        "quiet": "volume=-50dB",
        "poor": "highpass=f=1200,lowpass=f=1600,volume=-16dB",
    }.get(fields[-1], "anull")
    subprocess.run(
        [
            ".venv/bin/ffmpeg",
            "-loglevel",
            "error",
            "-nostdin",
            "-i",
            wav,
            "-af",
            effect,
            "-c:a",
            "libopus",
            out,
        ],
        check=True,
    )
