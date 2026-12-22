#!/bin/bash
# Runs SpeakUp on this computer with local models only. No paid API, bound to 127.0.0.1 only.
#
#   speakup.sh start|stop|restart|status|doctor [learn|check] [host|docker]
#
# learn (default)  the learner's own server: http://127.0.0.1:8000/ with the existing PostgreSQL
#                  (docker compose service "postgres", volume speakup_postgres-data). Recordings stay in
#                  the browser profile that opens this address.
# check            a throwaway copy for automated checks: http://127.0.0.1:28000/ with a temporary
#                  PostgreSQL container. Different address, so a different browser storage and database.
# host (default)   services run as processes of this computer: the conditions Phases 4.1-6 verified.
# docker           services run in containers. Same address, same database, same models.
# doctor           checks everything a start needs. Installs, downloads and changes nothing.
#
# Settings (environment): SPEAKUP_WHISPER=base|small|medium
#                         SPEAKUP_WHISPER_KO=small|medium|base (finished Korean answers, host mode)
#                         SPEAKUP_COACH_MODEL, SPEAKUP_REVIEW_MODEL (Ollama, default qwen3:4b)
#                         SPEAKUP_OLLAMA=http://127.0.0.1:11434
#
# Nothing here opens a camera, microphone or speaker. The script never deletes learner data.
set -eu
cd "$(dirname "$0")/../../.."
root=$PWD
action=${1:-status}
profile=${2:-learn}
mode=${3:-}
case "$profile" in
learn) web=8000 agg=8001 coach=8002 desk=8090 project=$(basename "$root" | tr '[:upper:]' '[:lower:]') prefix=presentation-coach ;;
check) web=28000 agg=28001 coach=28002 desk=28090 project=speakup-check prefix=speakup-check ;;
*) echo "profile: learn | check" >&2; exit 2 ;;
esac
case "$mode" in "" | host | docker) ;; *) echo "mode: host | docker" >&2; exit 2 ;; esac
# The Dock app uses the same learner profile and PID files. It does not need
# the research desk, export tool or an eager four-hour Ollama residency.
desktop=0
if test "${SPEAKUP_DESKTOP:-0}:$profile:${mode:-host}" = 1:learn:host; then desktop=1; fi
private=${SPEAKUP_PRIVATE:-$HOME/SpeakUp-private}
if test "$profile" = learn; then data=$private/phase6; else data=$root/.venv/phase6-check; fi
state=$data/run
model=${SPEAKUP_WHISPER:-base}
# Finished Korean answers: small instead of base, never below the chosen model.
korean=${SPEAKUP_WHISPER_KO:-$(if test "$model" = base; then echo small; else echo "$model"; fi)}
llm=${SPEAKUP_COACH_MODEL:-qwen3:4b}
review=${SPEAKUP_REVIEW_MODEL:-qwen3:4b}
ollama=${SPEAKUP_OLLAMA:-http://127.0.0.1:11434}
ollama=${ollama%/}
ollama=${ollama%/v1}
tools=artifacts/phase6.1/run
say() { printf '%s\n' "$*"; }
up() { curl -s -f -o /dev/null -m 8 "http://127.0.0.1:$1$2"; }
listening() { lsof -nP -iTCP:"$1" -sTCP:LISTEN > /dev/null 2>&1; }
forget() { for f in "$@"; do rm -f "${state:?}/${f:?}"; done; }
born() { ps -o lstart= -p "$1" 2> /dev/null | tr -s ' ' | sed 's/^ //; s/ $//' || true; }
# A process number alone is not enough: after a reboot it can belong to another program.
alive() { # sets pid
  test -f "$state/$1.pid" || return 1
  pid=$(sed -n 1p "$state/$1.pid") when=$(sed -n 2p "$state/$1.pid")
  test -n "$when" && test "$(born "$pid")" = "$when"
}
running_mode() { if test -f "$state/mode"; then cat "$state/mode"; else echo host; fi; }
compose() {
  set -- -f docker-compose.yml -f $tools/compose.local.yml $(test "$profile" = learn || echo "-f $tools/compose.check.yml") "$@"
  SPEAKUP_WHISPER_NAME=$model SPEAKUP_WHISPER_DIR=$root/.venv/whisper/$model docker compose -p "$project" "$@"
}
in_docker() { test "$(docker inspect -f '{{.State.Running}}' "$prefix-$1" 2> /dev/null)" = true; }
any_alive() {
  for name in web agg coach desk; do if alive $name; then return 0; fi; done
  test "$(running_mode)" = docker && in_docker audio
}

database_url() { # learn profile. Only POSTGRES_* and DATABASE_URL are read from .env.
  pick() { test -f .env && grep -E "^$1=" .env | tail -1 | cut -d= -f2- || true; }
  user=$(pick POSTGRES_USER) pass=$(pick POSTGRES_PASSWORD) name=$(pick POSTGRES_DB) url=$(pick DATABASE_URL)
  case "$url" in *@postgres:*) url= ;; esac # the Compose-internal host name does not resolve on the host
  printf '%s' "${url:-postgresql://${user:-speakup}:${pass:-speakup}@127.0.0.1:5432/${name:-speakup}}"
}

doctor() { # $1: --owned when this script's own services hold the ports
  ports=$web,$desk
  if test "$mode" = host; then ports=$web,$agg,$coach,$desk; fi
  if test "$desktop" = 1; then ports=$web,$agg,$coach; fi
  db=
  if test "$profile" = learn; then db=$(database_url); fi
  DOCTOR_DB=$db python3 $tools/doctor.py check --mode "$mode" --ports "$ports" --ollama "$ollama" \
    --review "$review" --coach "$llm" --whisper "$model" ${1:+"$1"}
}

halt() { # only the processes or containers this script started; the database keeps running
  for name in desk web agg coach; do
    if alive $name; then
      kill -TERM "$pid" 2> /dev/null || true
      for i in $(seq 1 40); do alive $name || break; sleep 0.5; done
      if alive $name; then kill -KILL "$pid" 2> /dev/null || true; fi
    fi
    forget "$name.pid"
  done
  if test "$(running_mode)" = docker; then
    # The containers hold no learner data. Removing them also removes their temporary files.
    compose rm -s -f audio aggregator coach > /dev/null 2>&1 || true
  fi
  clean
}
clean() { # working copies of a recording that a killed analysis could not remove itself
  if test -d "$state/tmp"; then find "${state:?}/tmp" -mindepth 1 -delete; fi
}

stop() {
  halt
  if test "$profile" = check; then
    if test "$(running_mode)" = docker; then compose down -v > /dev/null 2>&1 || true; fi
    docker stop speakup-p6-check > /dev/null 2>&1 || true
    forget db.url
    say "check: 서비스와 임시 데이터베이스를 종료했습니다."
  else
    say "learn: 서비스를 종료했습니다. 계정, 학습 기록, 녹음은 그대로입니다."
  fi
  forget mode
}

status() {
  if test "$(running_mode)" = docker; then
    for name in audio aggregator coach; do
      if in_docker $name; then say "  $name  실행 중 (Docker)"; else say "  $name  꺼짐 (Docker)"; fi
    done
  else
    for pair in "web:$web:/api/health/db" "agg:$agg:/healthz" "coach:$coach:/healthz"; do
      name=${pair%%:*} rest=${pair#*:}
      port=${rest%%:*} path=${rest#*:}
      if ! alive "$name"; then say "  $name  꺼짐      127.0.0.1:$port"
      elif up "$port" "$path"; then say "  $name  실행 중  127.0.0.1:$port"
      else say "  $name  응답 없음 127.0.0.1:$port (로그 $state/$name.log)"; fi
    done
  fi
  if alive desk; then say "  desk  실행 중  127.0.0.1:$desk"; else say "  desk  꺼짐      127.0.0.1:$desk"; fi
  if any_alive; then
    say "  지금 할 수 있는 일"
    python3 $tools/doctor.py ready "http://127.0.0.1:$web"
  else
    say "  시작: bash artifacts/phase6/run/speakup.sh start"
    return 1
  fi
}

start_database() { # host mode
  if test "$profile" = learn; then
    if ! listening 5432; then docker compose -p "$project" up -d --wait postgres > /dev/null 2>&1; fi
    database=$(database_url)
  elif test -f "$state/db.url" && docker exec speakup-p6-check pg_isready -U speakup > /dev/null 2>&1; then
    database=$(cat "$state/db.url") # restart: the temporary database of this run is still up
  else
    docker rm -f speakup-p6-check > /dev/null 2>&1 || true
    secret=$(openssl rand -hex 24)
    POSTGRES_PASSWORD=$secret docker run --name speakup-p6-check --rm -d -p 127.0.0.1:28432:5432 \
      --tmpfs /var/lib/postgresql/data -e POSTGRES_USER=speakup -e POSTGRES_PASSWORD -e POSTGRES_DB=speakup \
      postgres:16-alpine > /dev/null
    until docker exec speakup-p6-check pg_isready -h 127.0.0.1 -U speakup > /dev/null 2>&1; do sleep 1; done
    database=postgresql://speakup:$secret@127.0.0.1:28432/speakup
    (umask 077 && printf '%s' "$database" > "$state/db.url")
  fi
}

run() { # name, directory, command...
  name=$1 dir=$2
  shift 2
  (cd "$dir" && exec nohup "$@" > "$state/$name.log" 2>&1 < /dev/null) &
  child=$!
  { echo $child; born $child; } > "$state/$name.pid"
}

start_host() {
  start_database
  whisper=$model # base comes from the Hugging Face cache by name, as verified before
  if test "$model" != base; then whisper=$(python3 $tools/doctor.py whisper "$model"); fi
  whisper_ko=$(python3 $tools/doctor.py whisper "$korean")
  (
    export PATH="$root/.venv/bin:$PATH" PYTHONPATH="$root" HF_HUB_OFFLINE=1 NUMBA_CACHE_DIR="$root/.venv/numba"
    export STT_PROVIDER=local WHISPER_MODEL=$whisper WHISPER_KO_MODEL=$whisper_ko LLM_PROVIDER=ollama OLLAMA_MODEL=$llm OLLAMA_REVIEW_MODEL=$review
    export OLLAMA_BASE_URL=$ollama/v1 DATABASE_URL=$database
    (umask 077 && mkdir -p "$state/tmp")
    export TMPDIR=$state/tmp
    export AUDIO_URL=http://127.0.0.1:$web AGGREGATOR_URL=http://127.0.0.1:$agg COACH_URL=http://127.0.0.1:$coach
    # No paid or external model API can be reached from these processes.
    unset GOOGLE_API_KEY ANTHROPIC_API_KEY JEONBUK_API_KEY OPENAI_API_KEY
    run coach services/coach uvicorn app.main:app --host 127.0.0.1 --port "$coach"
    run agg services/aggregator uvicorn app.main:app --host 127.0.0.1 --port "$agg"
    run web services/audio-pipeline/app uvicorn main:app --host 127.0.0.1 --port "$web"
  )
}

start_docker() {
  # Hub cache entries are links a container cannot follow. Give it plain files: hard links, no copy.
  folder=$(python3 $tools/doctor.py whisper "$model")
  plain=$root/.venv/whisper/$model
  mkdir -p "$plain"
  for f in config.json tokenizer.json vocabulary.txt model.bin; do
    real=$(python3 -c 'import os, sys; print(os.path.realpath(sys.argv[1]))' "$folder/$f")
    test "$real" -ef "$plain/$f" || ln -f "$real" "$plain/$f" 2> /dev/null || cp "$real" "$plain/$f"
  done
  # Inside a container 127.0.0.1 is the container itself.
  OLLAMA_BASE_URL=$(printf '%s' "$ollama" | sed -E 's#//(127\.0\.0\.1|localhost)#//host.docker.internal#')/v1
  export OLLAMA_BASE_URL OLLAMA_MODEL=$llm OLLAMA_REVIEW_MODEL=$review LLM_PROVIDER=ollama STT_PROVIDER=local
  export GOOGLE_API_KEY= ANTHROPIC_API_KEY= JEONBUK_API_KEY=
  if test "$profile" = learn; then
    DATABASE_URL=$(database_url | sed -E 's#@(127\.0\.0\.1|localhost):5432/#@postgres:5432/#')
    export DATABASE_URL
  fi
  # Build only when the sources changed, so that a start also works without a network.
  sum=$(find services packages/schema -type f -not -path '*/__pycache__/*' -not -path '*/samples/*' -print0 | sort -z | xargs -0 shasum | shasum | cut -d' ' -f1)
  if test "$(cat "$state/image.sum" 2> /dev/null)" != "$sum" ||
    ! docker image inspect "$project-audio" "$project-coach" "$project-aggregator" > /dev/null 2>&1; then
    say "Docker 이미지를 만듭니다(처음에는 몇 분, 약 2.7GB)…"
    compose build audio aggregator coach > "$state/image.log" 2>&1 || { say "이미지 만들기 실패: $state/image.log" >&2; tail -5 "$state/image.log" >&2; return 1; }
    echo "$sum" > "$state/image.sum"
  fi
  compose up -d --no-build postgres audio aggregator coach > "$state/compose.log" 2>&1 ||
    { say "컨테이너 시작 실패: $state/compose.log" >&2; tail -5 "$state/compose.log" >&2; return 1; }
}

still_up() { if test "$mode" = docker; then in_docker audio; else alive web; fi; }
give_up() {
  say "$1 마지막 로그:" >&2
  if test "$mode" = docker; then docker logs --tail 6 "$prefix-audio" >&2 2>&1 || true; else tail -6 "$state/web.log" >&2 || true; fi
  stop
  exit 1
}

start() {
  mkdir -p "$state" "$data"
  chmod 700 "$data"
  # One start at a time. noclobber makes creating the lock file atomic.
  if test -f "$state/lock" && ! kill -0 "$(cat "$state/lock")" 2> /dev/null; then forget lock; fi
  (set -C; echo $$ > "$state/lock") 2> /dev/null || { say "$profile: 다른 창에서 시작하는 중입니다." >&2; exit 1; }
  trap 'forget lock' EXIT
  if any_alive; then say "$profile: 이미 실행 중입니다. 상태는 status, 다시 시작은 restart 를 쓰세요." >&2; exit 1; fi
  say "실행 환경을 검사합니다($mode)…"
  doctor || { say "위 항목을 해결한 뒤 다시 시작하세요." >&2; exit 1; }

  # The served pages are the production build of the current sources.
  built=services/audio-pipeline/app/static/index.html
  if test ! -f "$built" || test -n "$(find apps/web/src apps/web/public apps/web/*.html apps/web/vite.config.ts -newer "$built" -print -quit)"; then
    say "웹 화면을 빌드합니다…"
    (cd apps/web && npm run build > "$state/build.log" 2>&1) || { say "빌드 실패: $state/build.log" >&2; exit 1; }
  fi
  # The export page has to be served from the same address as the app to read its browser storage.
  # It is a validation tool, not part of the product: it lives in the build output only.
  if test "$desktop" = 0; then cp artifacts/phase6/tools/export.html services/audio-pipeline/app/static/phase6-export.html; fi

  say "서비스를 시작합니다(Whisper $model 적재 포함)…"
  clean
  echo "$mode" > "$state/mode"
  "start_$mode" || { stop; exit 1; }
  if test "$desktop" = 0; then
    run desk "$root" python3 artifacts/phase6/tools/desk.py --port "$desk" --data "$data" --app "http://127.0.0.1:$web"
  fi
  for i in $(seq 1 180); do
    if up "$web" /api/health/ready && { test "$desktop" = 1 || up "$desk" /api/ping; }; then break; fi
    if test "$i" -gt 3 && ! still_up; then give_up "시작 실패."; fi
    sleep 1
  done
  up "$web" /api/health/ready || give_up "시작 시간 초과."
  if test "$desktop" = 1; then return 0; fi
  # A cold local model can exceed the 25-second limit of the first OPIc review. Load it now, and see it answer.
  for m in $(printf '%s\n' "$review" "$llm" | sort -u); do
    curl -s -f -m 180 "$ollama/api/generate" \
      -d "{\"model\":\"$m\",\"prompt\":\"hi\",\"stream\":false,\"keep_alive\":\"4h\",\"options\":{\"num_predict\":1}}" > /dev/null ||
      say "  주의: Ollama $m 이 응답하지 않습니다. 오픽 분석이나 코칭이 실패할 수 있습니다."
  done
  say ""
  result=0
  python3 $tools/doctor.py ready "http://127.0.0.1:$web" || result=$?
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
  return $result
}

case "$action" in
start) mode=${mode:-host}; start ;;
stop) stop ;;
restart) mode=${mode:-$(running_mode)}; halt; start ;;
status) status ;;
doctor) mode=${mode:-$(running_mode)}; if any_alive; then doctor --owned; else doctor; fi ;;
*) echo "usage: speakup.sh start|stop|restart|status|doctor [learn|check] [host|docker]" >&2; exit 2 ;;
esac
