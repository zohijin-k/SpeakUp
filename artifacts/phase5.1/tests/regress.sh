#!/bin/bash
# Redirect all screenshots and evidence away from the older phase directories.
set -eu
d=artifacts/phase5.1
tmp=$(mktemp -d "$d/qa-XXXXXX")
if [[ ${1:-all} != opic ]]; then
  sed "s|artifacts/phase5/|$d/|g" artifacts/phase5/tests/regress.sh > "$tmp/legacy.sh"
  bash "$tmp/legacy.sh" > "$d/evidence/regression.log"
  cp "$(head -1 "$d/evidence/regression.log")/screens/confirmed.jpg" "$d/screens/confirmed.jpg"
fi
if [[ ${1:-all} != legacy ]]; then
  for test in privacy journey loop empty-retry; do
    sed "s|artifacts/phase5/screens/|$d/screens/|g" "artifacts/phase5/tests/$test.mjs" > "$tmp/$test.mjs"
    bash artifacts/phase4.3/tests/run.sh "$tmp/$test.mjs" > "$d/evidence/$test.log" 2>&1
    echo "$test PASS"
  done
  .venv/bin/python artifacts/phase5/tests/languages.py > "$d/evidence/languages.log"
  bash artifacts/phase4.3/tests/run.sh "$d/tests/review.mjs" > "$d/evidence/review.log" 2>&1
fi
