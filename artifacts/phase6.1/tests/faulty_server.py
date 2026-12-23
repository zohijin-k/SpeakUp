"""The unmodified audio service with a switch that makes local Whisper fail. Development check only.

The switch is the text of the file named by FAULT_FILE, read at every transcription:
  oom     raise the error CTranslate2 raises when it cannot allocate memory
  slow    wait 8 seconds first, so that a test can interrupt a running analysis
Everything else is the real service: FFmpeg, Whisper, prosody, PostgreSQL, Ollama.
"""
import os
import sys
import time
from pathlib import Path

os.chdir("services/audio-pipeline/app")
sys.path.insert(0, ".")
import main  # noqa: E402
import speech  # noqa: E402
import uvicorn  # noqa: E402

real = speech.stt._transcribe_local


def transcribe(*args, **kwargs):
    flag = Path(os.environ["FAULT_FILE"])
    fault = flag.read_text().strip() if flag.exists() else ""
    if fault == "oom":
        raise RuntimeError("mkl_malloc: failed to allocate memory")
    if fault == "slow":
        time.sleep(8)
    return real(*args, **kwargs)


speech.stt._transcribe_local = transcribe
uvicorn.run(main.app, host="127.0.0.1", port=int(sys.argv[1]))
