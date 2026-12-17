# 무음 재현

[Phase 1.1 환경 및 합성 입력 준비](../phase1.1/REPRODUCTION.md)를 따른다. 검증용 WAV와 기존 합성 아바타 영상, 모델은 Git 외부 자산이다. Chrome에서 실행하는 모든 시험은 [silent.mjs](../phase1.1/tests/silent.mjs)를 통해 가상 장치, 가상 음성 파일, 음소거, 브라우저 인식 차단, TTS 대체를 적용한다. 실제 녹음이나 실제 장치를 사용하지 않는다.

아래 명령은 저장소 루트에서 실행한다. 첫 터미널은 임시 DB와 루프백 서비스 전용이다. 38463, 15175, 18001~18003 및 장애 주입용 18101~18104가 비어 있어야 한다. 로컬 Ollama qwen3:4b와 Whisper base 캐시, Chrome, FFmpeg, Poppler 및 PostgreSQL 16 Alpine 이미지가 필요하다.

```sh
shasum -a 256 -c artifacts/phase1.1/evidence/inputs.sha256
(cd apps/web && npm run build)
bash artifacts/phase2/tests/pattern.sh
bash artifacts/phase2/tests/stack.sh
```

두 번째 터미널에서 실행한다. Playwright가 .venv/node_modules에 있으면 PLAYWRIGHT_MODULE 설정을 생략한다. 새 시험은 로그와 캡처를 교체하므로 이전 결과를 보존할 때 별도 작업 트리를 사용한다.

```sh
set -e
export PLAYWRIGHT_MODULE="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs"
export QA_DB_PASSWORD="$(cat .venv/phase2-key)" HF_HUB_OFFLINE=1
export PATH="$PWD/.venv/bin:$PATH"
d=artifacts/phase2
t=artifacts/phase1.1/tests
for name in checks reject grounding_test contract reliability faults; do
  .venv/bin/python -u "$t/$name.py" > "$d/evidence/$name.log" 2>&1
done
.venv/bin/python "$d/tests/regression.py" semantic voice browser-cases language seek recovery withheld journey
.venv/bin/python "$d/tests/audit.py" > "$d/evidence/audit.log"
node "$d/tests/modes.mjs" voice avatar camera > "$d/evidence/modes.log" 2>&1
node "$d/tests/failures.mjs" > "$d/evidence/failures.log" 2>&1
node "$d/tests/boundaries.mjs" > "$d/evidence/boundaries.log" 2>&1
node "$d/tests/static.mjs" > "$d/evidence/static-browser.log" 2>&1
.venv/bin/python "$d/tests/inspect_media.py" > "$d/evidence/media.log"
.venv/bin/ffmpeg -nostdin -v error -xerror -i .venv/phase2-replay.mp4 -fps_mode passthrough -enc_time_base demux -f null -
pdftotext -layout .venv/phase2-report.pdf - | grep 'AI가 선택한 연습'
.venv/bin/ruff check --select F,E9 services packages "$d/tests"
git diff --check
unset QA_DB_PASSWORD
```

첫 터미널에서 Ctrl+C로 시험 스택을 종료한다. 종료 핸들러가 이 스택의 프로세스와 일회용 DB를 정리한다. 임시 비밀번호, 원본 합성 녹화 파일, 내보낸 파일, 서비스 전체 로그는 커밋에 포함하지 않는다.

[regression.py](tests/regression.py)는 Phase 1.1 원본을 유지하고 .venv에 실행용 사본을 만든다. 모드 선택 동작을 추가하고 카메라 단일 녹화, 장치 해제 후 DOM 제거에 맞춰 단언을 변경했다. [seek.mjs](../phase1.1/tests/seek.mjs)는 과거 이중 파일을 계속 검증한다. [audit.py](tests/audit.py)는 Phase 1.1 검산기를 새 로그에 적용한다. [audit_server.py](tests/audit_server.py)는 시험 프로세스에서 FFmpeg·STT가 읽는 임시 파일과 변환 출력의 크기 및 해시만 기록한다. 실행 시점에 따라 합성 발화의 시작 위치, 모델 출력, 프레임 수와 파일 해시는 달라질 수 있다.
