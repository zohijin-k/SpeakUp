"""The free talk and presentation samples once more, spoken by macOS voices (written to files, never played),
with light noise, transcribed by an installed Whisper model. Only whether an item is there is compared.

  OLLAMA_MODEL=qwen3:4b OLLAMA_BASE_URL=http://127.0.0.1:11434/v1 .venv/bin/python artifacts/interview/eval/story_spoken.py base|small <folder for sound files>
"""

import asyncio
import contextlib
import io
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel
from faster_whisper.audio import decode_audio

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))
from services.coach.app import story  # noqa: E402

VOICES = ["Yuna", "Reed (한국어(한국))", "Shelley (한국어(한국))", "Eddy (한국어(한국))"]


async def main(model, folder):
    data = json.loads((Path(__file__).parent / "stories.json").read_text())["test"]
    local = ROOT / ".venv/whisper" / model
    whisper = WhisperModel(str(local) if local.exists() else model, device="cpu", compute_type="int8")
    agree = total = invented = 0
    for n, x in enumerate(data):
        file = Path(folder) / f"{x['id']}.aiff"
        if not file.exists():
            subprocess.run(["say", "-v", VOICES[n % 4], "-r", "200", "-o", file, " ".join(x["s"])], check=True)
        sound = decode_audio(str(file), sampling_rate=16000)
        sound = sound + np.random.default_rng(n).normal(0, 0.01, len(sound)).astype("float32")
        heard = " ".join(p.text.strip() for p in whisper.transcribe(sound, language="ko", beam_size=5, vad_filter=True)[0])
        with contextlib.redirect_stdout(io.StringIO()):
            out = await story.review(story.StoryRequest(kind=x["kind"], text=heard or "."))
        found = {i.id: i.quote for i in out.items if i.found}
        keys = [k for k, *_ in story.KINDS[x["kind"]]["items"]]
        # An empty transcript is checked for nothing, so none of its items count as right.
        wrong = [k for k in keys if not out.items or (k in found) != bool(x[k])]
        total += len(keys)
        agree += len(keys) - len(wrong)
        invented += sum(k in found for k in wrong)
        if wrong:
            print(f"  {x['id']} {out.status} {wrong}: {heard or '(empty)'}")
    print(f"{agree}/{total} agree, {invented} wrongly found")


asyncio.run(main(*sys.argv[1:]))
