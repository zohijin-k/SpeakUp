#!/bin/bash
set -eu
d=artifacts/phase5.1
e=$d/evidence
shasum -a 256 -c "$e/design.sha256"
for f in phase4/tests/engine phase4.1/tests/evidence phase4.1/tests/quality phase4.1/tests/holdout phase5/tests/evidence phase3/tests/retry; do
  python "artifacts/$f.py" > "$e/$(echo "$f" | tr / -).log"
done
python "$d/tests/controls.py" > "$e/controls.log"
python artifacts/phase4.1/tests/holdout.py .venv/q51/baseline > "$e/grammar-before.log"
node artifacts/phase5/tests/generate.mjs > "$e/simulation.log"
python artifacts/phase5/tests/audio.py > "$e/audio.log"
