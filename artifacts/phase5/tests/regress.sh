#!/bin/bash
set -e
tmp=$(mktemp -d artifacts/phase5/qa-XXXXXX)
logs=artifacts/phase5/evidence
mkdir -p "$tmp"/{screens,after,evidence,flow}
for file in artifacts/phase4.3/tests/*.mjs; do
  sed -e "s|artifacts/phase4.3/|$tmp/|g" -e 's/english.html?exam=opic/english.html?exam=opic\&legacy/g' "$file" >"$tmp/$(basename "$file")"
done
echo "$tmp"
cp artifacts/phase4.3/compare.html "$tmp/"
ln -s ../../phase4.3/before "$tmp/before"
failed=0
names="screens states workspace returning flow bank journey confirm immediate faults modes failures boundaries static gallery"
for name in ${*:-$names}; do
  args=()
  if [[ "$name" = screens || "$name" = states ]]; then args=(after); fi
  if bash artifacts/phase4.3/tests/run.sh "$tmp/$name.mjs" "${args[@]}" > "$logs/regression-$name.log" 2>&1; then
     echo "$name PASS"
  else
     echo "$name FAILED"
     failed=1
  fi
done
exit "$failed"
