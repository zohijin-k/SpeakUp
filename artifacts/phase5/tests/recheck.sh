#!/bin/bash
# Optional second QA process against the same disposable DB, for an in-flight build.
set -eu
export PATH="$PWD/.venv/bin:$PATH" PYTHONPATH="$PWD" HF_HUB_OFFLINE=1 NUMBA_CACHE_DIR="$PWD/.venv/numba"
export WHISPER_MODEL=base STT_PROVIDER=local
export DATABASE_URL="postgresql://speakup:$(cat .venv/phase2-key)@127.0.0.1:38463/speakup"
(cd services/audio-pipeline/app && exec uvicorn main:app --host 127.0.0.1 --port 18004) >.venv/phase5-qa.log 2>&1 &
pid=$!
trap 'kill -TERM "$pid"' EXIT
sleep 5
QA_OPIC_URL=http://127.0.0.1:18004/api/ PYTHONPATH=.venv/toeic-tts python artifacts/phase5/tests/quality.py
