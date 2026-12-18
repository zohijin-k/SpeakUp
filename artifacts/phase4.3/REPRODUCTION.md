# 화면 비교와 무음 테스트 재현

결과만 볼 때는 [compare.html](compare.html)을 로컬 브라우저에서 연다. 서버나 로그인 없이 전후를 선택하고 그림을 클릭해 원본 크기로 볼 수 있다. [대표 여정](JOURNEYS.md)도 이미 저장해 두었다.

## 준비

테스트 명령은 저장소 루트 기준이다. 실행하면 같은 이름의 증거와 캡처를 교체한다. 기존 결과를 보존하려면 별도 작업 사본에서 실행한다.

1. [Phase 2 환경 준비](../phase2/REPRODUCTION.md)와 [Phase 4의 로컬 분석 설정](../phase4/REPRODUCTION.md)을 따른다. 웹 의존성, Python 가상 환경, Chrome, Playwright, Docker의 PostgreSQL 16 Alpine 이미지, FFmpeg, Whisper base 캐시와 로컬 Ollama qwen3:4b가 필요하다.
2. 가상 입력 `.venv/phase2.y4m`, `.venv/phase3.wav`, `artifacts/baseline-verification/evidence/K.wav`와 MediaPipe의 task 파일, `.venv/chart.umd.min.js`를 확인한다. 해당 로컬 자산과 모델은 이 커밋에 포함되지 않는다. 가상 장치 옵션은 그대로 유지한다.
3. 15175, 18001~18003, 38463 포트를 비워 둔다. 첫 터미널에서 아래 명령을 실행한다. 서비스를 종료할 때 이 터미널에서 Ctrl+C를 누르면 전용 DB와 임시 키가 정리된다.

```sh
set -e
export PATH="$PWD/.venv/bin:$PATH" PYTHONPATH="$PWD" HF_HUB_OFFLINE=1 NUMBA_CACHE_DIR="$PWD/.venv/numba"
d=artifacts/phase4.3
mkdir -p "$d/after" "$d/before" "$d/evidence" "$d/flow" "$d/screens"
python artifacts/phase4/tests/engine.py
(cd apps/web && npm run build) > "$d/evidence/build.log" 2>&1
bash artifacts/phase2/tests/stack.sh
```

## 새 화면과 회귀 검사

두 번째 터미널에서 실행한다. [실행기](tests/run.sh)는 Codex 로컬 환경의 Playwright 경로를 기본으로 사용한다. 위치가 다르면 `PLAYWRIGHT_MODULE`을 설치된 playwright/index.mjs의 절대 경로로 지정한다.

```sh
set -e
d=artifacts/phase4.3
for name in screens states; do
  bash "$d/tests/run.sh" "$d/tests/$name.mjs" after > "$d/evidence/$name.log" 2>&1
done
for name in workspace returning flow bank journey confirm immediate faults modes failures boundaries static gallery; do
  bash "$d/tests/run.sh" "$d/tests/$name.mjs" > "$d/evidence/$name.log" 2>&1
done
cat "$d/evidence/gallery.log"
git diff --check
```

- `screens`와 `states`는 전후 비교용 그림을 만든다. `returning`과 `flow`는 복습이 필요한 계정, 빈 계정, 첫 방문, 가상 녹음 과정을 담는다. `gallery`는 저장된 변경 전 화면도 사용한다.
- `bank`는 전체 문항 배치를 확인한다. `journey`는 시험 시간을 단축하고 로컬에서 만든 `.venv/phase4-fixtures.json`으로 분석 응답을 대체한다. `confirm`은 15초간 실제 시간으로 가상 입력을 녹음해 로컬에서 전사한다. `modes`는 세 가지 방식으로 녹음하고 로컬 분석과 미디어 파일을 검사하므로 시간이 더 걸린다.
- 테스트는 일회용 계정을 쓴다. 날짜, 임의 식별자, 파일 해시와 모델의 문구는 매번 달라질 수 있다. 실패하면 해당 로그와 `.venv/phase2-*.log`에서 서비스를 확인한다. 전체 서비스 로그와 임시 키는 공유하지 않는다.

## 이전 화면을 새로 캡처할 때

기준 커밋 `2289d87`은 작업을 시작할 때의 4.2 웹 화면을 보존한 것이다. 위 스택을 유지한 채 별도 터미널에서 임시 사본을 띄운다. 현재 브랜치는 그대로 유지된다.

```sh
baseline=$(mktemp -d)
git archive 2289d87 apps/web | tar -x -C "$baseline"
ln -s "$PWD/apps/web/node_modules" "$baseline/apps/web/node_modules"
(cd "$baseline/apps/web" && AUDIO_URL=http://127.0.0.1:18001 node_modules/.bin/vite --host 127.0.0.1 --port 15176 --strictPort)
```

두 번째 터미널에서 아래 명령을 실행한 뒤 임시 서버도 Ctrl+C로 종료한다.

```sh
d=artifacts/phase4.3
QA_ROOT=http://127.0.0.1:15176/ bash "$d/tests/run.sh" "$d/tests/screens.mjs" before > "$d/evidence/baseline.log" 2>&1
QA_ROOT=http://127.0.0.1:15176/ bash "$d/tests/run.sh" "$d/tests/states.mjs" before > "$d/evidence/states-before.log" 2>&1
bash "$d/tests/run.sh" "$d/tests/gallery.mjs"
```

오픽 두 질문의 MP3는 웹 앱에 포함되어 있다. 음원을 다시 제작할 때만 기존 Piper와 LJ Speech 로컬 모델을 준비하고 `PYTHONPATH=.venv/toeic-tts .venv/bin/python artifacts/phase4.3/tests/narrate.py`를 실행한다. 이 명령은 파일을 교체하며 소리를 출력하지 않는다.
