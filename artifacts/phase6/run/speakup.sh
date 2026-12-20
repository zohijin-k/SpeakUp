#!/bin/bash
# Same command and same arguments as before. The implementation moved to Phase 6.1, which added
# "doctor" and Docker mode. The first version is kept in artifacts/phase6.1/evidence/speakup-phase6-original.sh.
exec bash "$(dirname "$0")/../../phase6.1/run/speakup.sh" "$@"
