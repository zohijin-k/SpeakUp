#!/bin/bash
set -eu
d=artifacts/phase4.1
mkdir -p .venv/skinshots "$d/.run"
# Reuse the Phase 4.1 harness without replacing the archived screenshots.
if [ "${1:-}" != legacy ]; then
  bash "$d/tests/regress.sh"
  node "$d/.run/layout.mjs"
fi
# The previous home is now the explicit guide. Logout moved into the account panel.
sed -e "s|artifacts/phase3/after/|.venv/skinshots/|g" \
    -e "s/go('index.html')/go('index.html#guide')/" \
    -e "s/\\.home a:first-child,.home a:last-child/.guide a:first-child,.guide a:last-child/" \
    -e 's/#start-session,#logout-btn/#start-session,.site-nav .account/' \
    -e "s/await p.waitForTimeout(155);/if (route.startsWith('index.')) await p.waitForSelector('.guide a'); else if (route.startsWith('create-project.')) await p.waitForSelector('#project-name'); else await p.waitForTimeout(155);/" \
    -e "s/await check('reviews',/await p.waitForSelector('#attempts a'); await check('reviews',/" \
    -e "s/shot \&\&/shot \&\& !process.env.NO_SHOTS \&\&/" \
    artifacts/phase3/tests/layout.mjs > "$d/.run/ui-layout.mjs"
node "$d/.run/ui-layout.mjs"
