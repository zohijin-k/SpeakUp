#!/bin/bash
# Runs the browser verifiers of Phases 4.3, 5 and 5.1 against the Phase 5.2 working tree.
# Copies are adapted by adapt.py (renamed labels and selectors only) and write into a temporary
# folder under artifacts/phase5.2, so the evidence of earlier phases is never overwritten.
# Needs the disposable QA stack (artifacts/phase2/tests/stack.sh) and a warm local Ollama model.
# usage: regress.sh [name ...]   names: the lists below
set -u
d=artifacts/phase5.2
tmp=$(mktemp -d "$d/qa-XXXXXX")
logs=$d/evidence/regression
mkdir -p "$tmp"/{screens,after,evidence,flow} "$logs"
cp artifacts/phase4.3/compare.html "$tmp/"
ln -s ../../phase4.3/before "$tmp/before"
legacy="screens states workspace returning flow bank journey confirm immediate faults modes failures boundaries static gallery"
opic="privacy journey loop empty-retry"
latest="review compare"
for f in artifacts/phase4.3/tests/*.mjs; do
  python3 "$d/tests/adapt.py" "$f" "$tmp/$(basename "$f")" "$tmp" || exit 1
done
for n in $opic; do python3 "$d/tests/adapt.py" "artifacts/phase5/tests/$n.mjs" "$tmp/opic-$n.mjs" "$tmp" || exit 1; done
for n in $latest; do python3 "$d/tests/adapt.py" "artifacts/phase5.1/tests/$n.mjs" "$tmp/v51-$n.mjs" "$tmp" || exit 1; done
all="$legacy $(for n in $opic; do echo "opic-$n"; done) $(for n in $latest; do echo "v51-$n"; done)"
failed=0
for name in ${*:-$all}; do
  args=()
  if [[ "$name" = screens || "$name" = states ]]; then args=(after); fi
  start=$(date +%s)
  if bash artifacts/phase4.3/tests/run.sh "$tmp/$name.mjs" ${args[@]+"${args[@]}"} > "$logs/$name.log" 2>&1; then
    echo "$name PASS $(( $(date +%s) - start ))s"
  else
    echo "$name FAILED $(( $(date +%s) - start ))s"
    failed=1
  fi
done
if [[ -z "${KEEP:-}" ]]; then rm -rf "$tmp"; else echo "kept $tmp"; fi
exit "$failed"
