#!/bin/bash
set -eu
export PLAYWRIGHT_MODULE="${PLAYWRIGHT_MODULE:-$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs}"
exec node "$@"
