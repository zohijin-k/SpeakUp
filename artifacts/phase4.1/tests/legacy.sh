#!/bin/bash
set -eu
d=artifacts/phase4.1
mkdir -p "$d/.run/"{screens,evidence}
sed 's|artifacts/phase2/|artifacts/phase4.1/.run/|g' artifacts/phase2/tests/browser.mjs > "$d/.run/browser.mjs"
for name in "$@"; do
 cp artifacts/phase2/tests/"$name".mjs "$d/.run/"
 node "$d/.run/$name.mjs" voice avatar camera > "$d/.run/$name.log" 2>&1
 grep 'PASS' "$d/.run/$name.log" | cut -c1-130
done
