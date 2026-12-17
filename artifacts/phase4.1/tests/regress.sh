#!/bin/bash
set -eu
d=artifacts/phase4.1
mkdir -p "$d/.run" .venv/q41/screens
# Reuse the Phase 4 harness. Results now open on save and the queue drains in place.
sed -e 's|artifacts/phase4/screens/|artifacts/phase4.1/screens/|g' \
 -e '/await wait(.*result.*);/a\
    await p.waitForFunction(() => !document.querySelector("#controls").innerText.includes("나중에 분석"));
' -e "s/assert.equal(count('analysis'), 11);/assert.equal(results.length, set * 11);/" \
 -e "s/s.stage === 'analysis'/s.stage === 'result'/" \
 -e '/results.push(field);/i\
    assert.equal(await p.getAttribute("body","data-state"),"result");
' artifacts/phase4/tests/journey.mjs > "$d/.run/journey.mjs"
sed -e 's|artifacts/phase4/screens/|.venv/q41/screens/|g' \
 -e "s/await click('다시 연습');/await click('기록'); await p.locator('#head button').first().click(); await p.check('input');/" artifacts/phase4/tests/layout.mjs > "$d/.run/layout.mjs"
sed 's|artifacts/phase4/screens/|artifacts/phase4.1/screens/|g' artifacts/phase4/tests/confirm.mjs > "$d/.run/confirm.mjs"
for test in "$@"; do
 path="$d/.run/$test.mjs"
 if [ "$test" = faults ]; then path=artifacts/phase4/tests/faults.mjs; fi
 node "$path" > "$d/evidence/$test.log"
done
