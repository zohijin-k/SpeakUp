"""The regression answers once more, spoken by macOS voices (written to files, never played), with light
noise, transcribed by an installed Whisper model and then checked.

  OLLAMA_MODEL=qwen3:4b OLLAMA_BASE_URL=http://127.0.0.1:11434/v1 .venv/bin/python artifacts/interview/eval/spoken.py base|small <folder for sound files>
"""

import asyncio
import contextlib
import io
import json
import re
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel
from faster_whisper.audio import decode_audio

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))
from services.coach.app import answer  # noqa: E402

VOICES = ["Yuna", "Reed (한국어(한국))", "Shelley (한국어(한국))", "Eddy (한국어(한국))"]


def errors(a, b):
    a, b = (re.sub(r"[^가-힣A-Za-z0-9]", "", x) for x in (a, b))
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        new = [i]
        for j, y in enumerate(b, 1):
            new.append(min(row[j] + 1, new[-1] + 1, row[j - 1] + (x != y)))
        row = new
    return row[-1] / len(a)


async def main(model, folder):
    data = json.loads((Path(__file__).parent / "answers.json").read_text())["test"]
    whisper = WhisperModel(str(ROOT / ".venv/whisper" / model), device="cpu", compute_type="int8")
    agree = total = praise = wrong_topic = 0
    rates, spent, length = [], 0.0, 0.0
    for n, x in enumerate(data):
        said = " ".join(x["a"])
        file = Path(folder) / f"{x['id']}.aiff"
        if not file.exists():
            subprocess.run(["say", "-v", VOICES[n % 4], "-r", "200", "-o", file, said], check=True)
        sound = decode_audio(str(file), sampling_rate=16000)
        sound = sound + np.random.default_rng(n).normal(0, 0.01, len(sound)).astype("float32")
        began = time.time()
        parts, _ = whisper.transcribe(sound, language="ko", beam_size=5, vad_filter=True, word_timestamps=True)
        heard = " ".join(p.text.strip() for p in parts)
        spent, length = spent + time.time() - began, length + len(sound) / 16000
        rates.append(errors(said, heard))
        with contextlib.redirect_stdout(io.StringIO()):
            out = await answer.review(answer.ReviewRequest(question=x["q"], role=x["role"], answer=heard or "."))
        wrong_topic += (out.status == "unrelated") and x["answered"]
        found = {i.id: i.quote for i in out.items}
        for key in ("action", "result") if x["kind"] == "experience" else ("example", "link"):
            ok = bool(found.get(key)) == bool(x[key])
            agree, total = agree + ok, total + 1
            praise += bool(found.get(key)) and not x[key]
            if not ok:
                print(f"  {x['id']} {key}: {found.get(key) or '-'} | {heard[:110]}")
    print(f"{model}: {100 * sum(rates) / len(rates):.1f}% characters wrong, {agree}/{total} agree, {praise} without evidence, "
          f"{wrong_topic} wrongly unrelated, {spent / length:.2f}s per second of speech")


asyncio.run(main(*sys.argv[1:]))
