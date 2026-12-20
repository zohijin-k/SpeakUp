#!/bin/bash
# Runs SpeakUp on this computer with the conditions that Phases 4.1–5.2 verified:
# host processes, local Whisper base, local Ollama qwen3:4b, no paid API, bound to 127.0.0.1 only.
#
#   speakup.sh start|stop|restart|status [learn|check]
#
# learn (default)  the learner's own server: http://127.0.0.1:8000/ with the existing PostgreSQL
#                  (docker compose service "postgres", volume speakup_postgres-data). Recordings stay in
#                  the browser profile that opens this address.
# check            a throwaway copy for automated checks: http://127.0.0.1:28000/ with a temporary
#                  PostgreSQL container. Different address, so a different browser storage and database.
#
# Nothing here opens a camera, microphone or speaker. The script never deletes learner data.
set -eu
cd "$(dirname "$0")/../../.."
action=${1:-status}
profile=${2:-learn}
case "$profile" in
learn) web=8000 agg=8001 coach=8002 desk=8090 ;;
check) web=28000 agg=28001 coach=28002 desk=28090 ;;
*) echo "profile: learn | check" >&2; exit 2 ;;
esac
private=${SPEAKUP_PRIVATE:-$HOME/SpeakUp-private}
if test "$profile" = learn; then data=$private/phase6; else data=$PWD/.venv/phase6-check; fi
state=$data/run
model=${SPEAKUP_WHISPER:-base}
llm=qwen3:4b
say() { printf '%s\n' "$*"; }
up() { curl -s -o /dev/null -m 3 "http://127.0.0.1:$1$2"; }
listening() { lsof -nP -iTCP:"$1" -sTCP:LISTEN > /dev/null 2>&1; }
alive() { test -f "$state/$1.pid" && kill -0 "$(cat "$state/$1.pid")" 2> /dev/null; }

halt() { # the four processes only; the database keeps running
  for name in desk web agg coach; do
    if alive $name; then
      pid=$(cat "$state/$name.pid")
      kill -TERM "$pid" 2> /dev/null || true
      for i in $(seq 1 20); do kill -0 "$pid" 2> /dev/null || break; sleep 0.5; done
    fi
    rm -f "$state/$name.pid"
  done
}

stop() {
  halt
  if test "$profile" = check; then
    docker stop speakup-p6-check > /dev/null 2>&1 || true
    rm -f "$state/db.url"
    say "check: 서비스와 임시 데이터베이스를 종료했습니다."
  else
    say "learn: 서비스를 종료했습니다. 계정, 학습 기록, 녹음은 그대로입니다."
  fi
}

status() {
  for pair in "web:$web:/api/health/db" "agg:$agg:/" "coach:$coach:/" "desk:$desk:/api/ping"; do
    name=${pair%%:*} rest=${pair#*:} port=${rest%%:*} path=${rest#*:}
    if alive $name && up "$port" "$path"; then say "  $name  실행 중  127.0.0.1:$port"; else say "  $name  꺼짐      127.0.0.1:$port"; fi
  done
  if curl -s -m 3 http://127.0.0.1:11434/api/tags | grep -q "\"$llm\""; then
    loaded=$(curl -s -m 3 http://127.0.0.1:11434/api/ps | grep -c "\"$llm\"" || true)
    say "  ollama $llm 설치됨, 메모리 적재 $( test "$loaded" -gt 0 && echo 예 || echo 아니오 )"
  else
    say "  ollama 꺼짐 또는 $llm 없음"
  fi
  say "  Whisper $model · 자료 폴더 $data"
}

start() {
  mkdir -p "$state" "$data"
  chmod 700 "$data"
  for name in web agg coach desk; do
    if alive $name; then say "$profile: 이미 실행 중입니다. 먼저 stop 하세요." >&2; exit 1; fi
  done
  for port in $web $agg $coach $desk; do
    if listening $port; then say "포트 $port 를 다른 프로그램이 쓰고 있습니다. 그 프로그램을 끄고 다시 시작하세요." >&2; exit 1; fi
  done
  test -x .venv/bin/uvicorn || { say ".venv 가상 환경이 없습니다(REPRODUCTION.md 참고)." >&2; exit 1; }
  test -d apps/web/node_modules || { say "apps/web 에서 npm ci 를 먼저 실행하세요." >&2; exit 1; }
  curl -s -m 3 http://127.0.0.1:11434/api/tags | grep -q "\"$llm\"" || {
    say "Ollama가 꺼져 있거나 $llm 모델이 없습니다. Ollama를 켜고 'ollama pull $llm' 을 실행하세요." >&2; exit 1; }
  if test "$model" = base; then
    ls "$HOME/.cache/huggingface/hub/models--Systran--faster-whisper-base/snapshots"/*/model.bin > /dev/null 2>&1 || {
      say "Whisper base 모델이 로컬 캐시에 없습니다." >&2; exit 1; }
  fi

  # Database. Only POSTGRES_* and DATABASE_URL are read from .env; provider and key settings are not.
  if test "$profile" = learn; then
    if ! listening 5432; then docker compose up -d postgres > /dev/null; fi
    pick() { test -f .env && grep -E "^$1=" .env | tail -1 | cut -d= -f2- || true; }
    user=$(pick POSTGRES_USER) pass=$(pick POSTGRES_PASSWORD) name=$(pick POSTGRES_DB) url=$(pick DATABASE_URL)
    case "$url" in *@postgres:*) url= ;; esac # the Compose-internal host name does not resolve on the host
    database=${url:-postgresql://${user:-speakup}:${pass:-speakup}@127.0.0.1:5432/${name:-speakup}}
  elif test -f "$state/db.url" && docker exec speakup-p6-check pg_isready -U speakup > /dev/null 2>&1; then
    database=$(cat "$state/db.url") # restart: the temporary database of this run is still up
  else
    docker rm -f speakup-p6-check > /dev/null 2>&1 || true
    secret=$(openssl rand -hex 24)
    POSTGRES_PASSWORD=$secret docker run --name speakup-p6-check --rm -d -p 127.0.0.1:28432:5432 \
      --tmpfs /var/lib/postgresql/data -e POSTGRES_USER=speakup -e POSTGRES_PASSWORD -e POSTGRES_DB=speakup \
      postgres:16-alpine > /dev/null
    until docker exec speakup-p6-check pg_isready -U speakup > /dev/null 2>&1; do sleep 1; done
    database=postgresql://speakup:$secret@127.0.0.1:28432/speakup
    (umask 077 && printf '%s' "$database" > "$state/db.url")
  fi

  # The served pages are the production build of the current sources.
  built=services/audio-pipeline/app/static/index.html
  if test ! -f "$built" || test -n "$(find apps/web/src apps/web/public apps/web/*.html apps/web/vite.config.ts -newer "$built" -print -quit)"; then
    say "웹 화면을 빌드합니다…"
    (cd apps/web && npm run build > "$state/build.log" 2>&1) || { say "빌드 실패: $state/build.log" >&2; exit 1; }
  fi
  # The export page has to be served from the same address as the app to read its browser storage.
  # It is a validation tool, not part of the product: it lives in the build output only.
  cp artifacts/phase6/tools/export.html services/audio-pipeline/app/static/phase6-export.html

  export PATH="$PWD/.venv/bin:$PATH" PYTHONPATH="$PWD" HF_HUB_OFFLINE=1 NUMBA_CACHE_DIR="$PWD/.venv/numba"
  export STT_PROVIDER=local WHISPER_MODEL=$model LLM_PROVIDER=ollama OLLAMA_MODEL=$llm
  export OLLAMA_BASE_URL=http://127.0.0.1:11434/v1 DATABASE_URL=$database
  export AUDIO_URL=http://127.0.0.1:$web AGGREGATOR_URL=http://127.0.0.1:$agg COACH_URL=http://127.0.0.1:$coach
  # No paid or external model API can be reached from these processes.
  unset GOOGLE_API_KEY ANTHROPIC_API_KEY JEONBUK_API_KEY OPENAI_API_KEY
  run() { # name, directory, command…
    name=$1 dir=$2
    shift 2
    (cd "$dir" && exec nohup "$@" > "$state/$name.log" 2>&1) &
    echo $! > "$state/$name.pid"
  }
  root=$PWD
  run web services/audio-pipeline/app uvicorn main:app --host 127.0.0.1 --port "$web"
  run agg services/aggregator uvicorn app.main:app --host 127.0.0.1 --port "$agg"
  run coach services/coach uvicorn app.main:app --host 127.0.0.1 --port "$coach"
  run desk "$root" python artifacts/phase6/tools/desk.py --port "$desk" --data "$data" --app "http://127.0.0.1:$web"

  say "서비스를 시작합니다(Whisper $model 적재 포함)…"
  for i in $(seq 1 120); do
    if up "$web" /api/health/db && up "$desk" /api/ping; then break; fi
    if ! alive web; then say "시작 실패: $state/web.log" >&2; tail -5 "$state/web.log" >&2; stop; exit 1; fi
    sleep 1
  done
  up "$web" /api/health/db || { say "시작 시간 초과: $state/web.log" >&2; stop; exit 1; }
  # A cold local model can exceed the 25-second limit of the first OPIc review. Load it now.
  curl -s -m 180 http://127.0.0.1:11434/api/generate \
    -d "{\"model\":\"$llm\",\"prompt\":\"hi\",\"stream\":false,\"keep_alive\":\"4h\",\"options\":{\"num_predict\":1}}" > /dev/null || true
  say ""
  say "  학습 화면      http://127.0.0.1:$web/"
  say "  검증 도구      http://127.0.0.1:$desk/   (원본 전사 작성, 세션 기록)"
  say "  자료 내보내기  http://127.0.0.1:$web/phase6-export.html"
  say "  종료           bash artifacts/phase6/run/speakup.sh stop $profile"
  say ""
  if test "$profile" = learn; then
    say "  항상 위 주소 그대로, 같은 Chrome 프로필로 여세요. 주소(localhost, 다른 포트)나 프로필이 바뀌면"
    say "  브라우저가 다른 저장소를 써서 이전 녹음이 보이지 않습니다."
  fi
}

case "$action" in
start) start ;;
stop) stop ;;
restart) halt; start ;;
status) status ;;
*) echo "usage: speakup.sh start|stop|restart|status [learn|check]" >&2; exit 2 ;;
esac
