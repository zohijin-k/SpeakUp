#!/bin/bash
set -eu
export QA_DB_PASSWORD="$(cat .venv/phase2-key)" HF_HUB_OFFLINE=1 PATH="$PWD/.venv/bin:$PATH"
d=artifacts/phase3
mkdir -p "$d/screens" "$d/.run"
sed 's|artifacts/phase2/|artifacts/phase3/|g' artifacts/phase2/tests/browser.mjs > "$d/.run/browser.mjs"
sed 's|artifacts/phase2/evidence|artifacts/phase3/evidence|g' artifacts/phase2/tests/regression.py > "$d/.run/regression.py"
for name in "$@"; do
 echo "$name"
 case "$name" in
 modes|boundaries|failures|static)
 cp "artifacts/phase2/tests/$name.mjs" "$d/.run/"
 node "$d/.run/$name.mjs" voice avatar camera > "$d/evidence/$name.log" 2>&1;;
 checks|reject|grounding_test|contract|reliability|faults)
 python -u "artifacts/phase1.1/tests/$name.py" > "$d/evidence/$name.log" 2>&1;;
 *) python "$d/.run/regression.py" "$name";;
 esac
done
