#!/bin/bash
set -eu
umask 077
key=.venv/phase2-key
test ! -e "$key"
export QA_DB_PASSWORD="$(openssl rand -hex 24)"
POSTGRES_PASSWORD="$QA_DB_PASSWORD" docker run --name speakup-phase2-qa --rm -d -p 127.0.0.1:38463:5432 --tmpfs /var/lib/postgresql/data -e POSTGRES_USER=speakup -e POSTGRES_PASSWORD -e POSTGRES_DB=speakup postgres:16-alpine
pids=""
cleanup() {
  if test -n "$pids"; then kill -TERM $pids || true; fi
  docker stop speakup-phase2-qa
  unlink "$key"
}
echo "$QA_DB_PASSWORD" > "$key"
trap cleanup EXIT
trap 'exit' INT TERM
until docker exec speakup-phase2-qa pg_isready -U speakup; do sleep 1; done
for s in audio agg coach web; do
  if test "$s" = audio; then
    export TMPDIR="$PWD/.venv/phase2-temp"
    mkdir -p "$TMPDIR"
    sed 's|exec uvicorn main:app --port 18001|exec python ../../../artifacts/phase2/tests/audit_server.py|' artifacts/phase1.1/tests/serve.sh | bash -s audio > ".venv/phase2-$s.log" 2>&1 &
    unset TMPDIR
  else
    bash artifacts/phase1.1/tests/serve.sh "$s" > ".venv/phase2-$s.log" 2>&1 &
  fi
  pids="$pids $!"
done
echo "QA stack $$"
wait
