#!/bin/bash
set -eu
export PYTHONPATH="$PWD" PATH="$PWD/.venv/bin:$PATH" HF_HUB_OFFLINE=1 NUMBA_CACHE_DIR="$PWD/.venv/numba"
export LLM_PROVIDER=ollama OLLAMA_MODEL=qwen3:4b OLLAMA_BASE_URL=http://127.0.0.1:11434/v1
d=artifacts/phase4
mkdir -p "$d/.run/after" "$d/.run/screens" "$d/.run/evidence"
for name in engine retry followup; do
  python "artifacts/phase3/tests/$name.py"
  echo "PASS Phase 3 $name"
done
for name in layout english; do
  sed 's|artifacts/phase3/after/|artifacts/phase4/.run/after/|g' "artifacts/phase3/tests/$name.mjs" > "$d/.run/$name.mjs"
done
node "$d/.run/layout.mjs" > "$d/evidence/legacy-layout.log"
tail -1 "$d/evidence/legacy-layout.log"
node "$d/.run/english.mjs" opic
sed 's|artifacts/phase2/|artifacts/phase4/.run/|g' artifacts/phase2/tests/browser.mjs > "$d/.run/browser.mjs"
for name in boundaries static failures modes; do
  cp "artifacts/phase2/tests/$name.mjs" "$d/.run/"
  if test "$name" = modes; then
    # The legacy harness hashes FormData before dispatch. Avoid stopping
    # between hashing and sending the last live chunk in the camera case.
    sed '/await p.waitForTimeout(9400);/a\
      if (mode === "camera") await p.waitForResponse(r=>r.url().endsWith("/transcribe") \&\& r.ok());
' artifacts/phase2/tests/modes.mjs > "$d/.run/$name.mjs"
  fi
  node "$d/.run/$name.mjs" voice avatar camera > "$d/.run/$name.log" 2>&1
  echo "PASS Phase 2 $name"
  grep 'PASS' "$d/.run/$name.log" | cut -c1-130
done
