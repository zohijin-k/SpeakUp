"""Runs one local Whisper model over the exported recordings, through the same steps as the service.

One model per process (CPU, int8, English, beam 5, word timestamps, VAD: the service settings), so load
time and peak memory belong to that model alone. The recording is decoded exactly as POST /api/english
decodes it and passed through the same evaluation code, so the result is what the learner would have
seen with that model. Results stay in the private folder.

  python artifacts/phase6/tools/stt.py --data ~/SpeakUp-private/phase6 --model base|small|medium
"""

import argparse
import json
import os
import resource
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("NUMBA_CACHE_DIR", str(Path(".venv/numba").resolve()))
sys.path.insert(0, "services/audio-pipeline/app")
import english  # noqa: E402
import opic  # noqa: E402
import toeic  # noqa: E402
from stt import STT  # noqa: E402

parser = argparse.ArgumentParser()
parser.add_argument("--data", required=True)
parser.add_argument("--model", required=True, choices=["base", "small", "medium"])
parser.add_argument("--redo", action="store_true", help="run again for recordings that already have a result")
args = parser.parse_args()
data = Path(args.data).expanduser()
out = data / "stt" / args.model
out.mkdir(parents=True, exist_ok=True)
ffmpeg = ".venv/bin/ffmpeg" if Path(".venv/bin/ffmpeg").exists() else "ffmpeg"

start = time.monotonic()
engine = STT("base" if args.model == "base" else str(Path(".venv/q51") / args.model), "cpu", "int8", provider="local")
load = time.monotonic() - start


def answer(question, wav):
    """The body of POST /api/english in services/audio-pipeline/app/routes/exams.py, with timing."""
    interview = question in opic.BANK
    took = {}

    def transcribe():
        t = time.monotonic()
        result = engine.transcribe(str(wav), language="en")
        took["stt"] = time.monotonic() - t
        return result

    if interview:
        metrics = english.acoustic(str(wav))
        result = transcribe() if metrics["volume"] is not None else {"full_text": "", "segments": []}
        return english.evaluate(question, result, metrics, "phase6", task=opic.assess,
                                recheck=lambda: engine.recheck_english(str(wav))), took
    with ThreadPoolExecutor(max_workers=1) as pool:
        acoustic = pool.submit(english.acoustic, str(wav))
        result = transcribe()
        metrics = acoustic.result()
    grade = english.evaluate(question, result, metrics, "phase6", task=toeic.assess)
    weak = len(grade["uncertain"])
    isolated = weak == 1 or (weak == 2 and len(grade["words"]) >= 10)
    if (isolated and grade["review"]["state"] in ("localized", "uncertain")
            and 1 <= metrics["seconds"] <= 15 and grade["task"]["status"] != "checked"):
        try:
            return toeic.reconcile(question, grade, engine.recheck_english(str(wav))), took
        except (RuntimeError, ValueError, OSError):
            pass
    return grade, took


done = 0
with tempfile.TemporaryDirectory() as folder:
    wav = Path(folder) / "answer.wav"
    for path in sorted((data / "items").glob("*.json")):
        item = json.loads(path.read_text())
        target = out / path.name
        if target.exists() and not args.redo:
            continue
        subprocess.run([ffmpeg, "-nostdin", "-loglevel", "error", "-y", "-f", "webm", "-i", str(data / "clips" / item["id"]),
                        "-map", "0:a:0", "-ar", "16000", "-ac", "1", str(wav)], check=True, timeout=60)
        t = time.monotonic()
        grade, took = answer(item["question"]["id"], wav)
        target.write_text(json.dumps({
            "id": item["id"], "sha": item["sha"], "model": args.model,
            "seconds": round(time.monotonic() - t, 3), "stt_seconds": round(took.get("stt", 0), 3),
            "grade": grade,
        }, ensure_ascii=False))
        target.chmod(0o600)
        done += 1
        print(args.model, done, item["exam"], item["kind"], round(time.monotonic() - t, 2), flush=True)
rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2**20  # bytes on macOS
(out / "_run.json").write_text(json.dumps({"model": args.model, "load": round(load, 2), "rss_mib": round(rss), "new": done, "at": time.time()}))
print(json.dumps({"model": args.model, "load_seconds": round(load, 2), "peak_rss_mib": round(rss), "recordings": done}))
