#!/bin/bash
set -eu
export PATH="$PWD/.venv/bin:$PATH" PYTHONPATH="$PWD" HF_HUB_OFFLINE=1 NUMBA_CACHE_DIR="$PWD/.venv/numba"
export LLM_PROVIDER=ollama OLLAMA_MODEL=qwen3:4b OLLAMA_BASE_URL=http://127.0.0.1:11434/v1
export AUDIO_URL=http://127.0.0.1:18001 AGGREGATOR_URL=http://127.0.0.1:18002 COACH_URL=http://127.0.0.1:18003
export WHISPER_MODEL=base STT_PROVIDER=local DATABASE_URL=postgresql://speakup:${QA_DB_PASSWORD:?}@127.0.0.1:38463/speakup
case "$1" in
audio) cd services/audio-pipeline/app; exec uvicorn main:app --port 18001 ;;
agg) cd services/aggregator; exec uvicorn app.main:app --port 18002 ;;
coach) cd services/coach; exec uvicorn app.main:app --port 18003 ;;
web) cd apps/web; exec node_modules/.bin/vite --host 127.0.0.1 --port 15175 --strictPort ;;
esac
