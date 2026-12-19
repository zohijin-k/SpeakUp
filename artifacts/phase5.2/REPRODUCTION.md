# 재현 절차

저장소 루트에서 실행한다. [Phase 5.1 환경](../phase5.1/REPRODUCTION.md)과 같은 도구를 쓴다: macOS, Node 26, Python 가상 환경(`.venv`), 시스템 Chrome, Docker, 로컬 Whisper base, `127.0.0.1:11434`의 Ollama `qwen3:4b`. 모든 브라우저 검사는 [무음 실행기](../phase1.1/tests/silent.mjs)를 거친다. 가상 카메라와 마이크만 쓰고 출력은 음소거한다. 실제 장치와 유료 API를 쓰지 않는다.

검사기는 같은 이름의 증거 파일을 덮어쓴다. 기존 증거를 남기려면 별도 사본에서 실행한다.

## 1. 일회용 스택

첫 터미널에서 실행한다. 임시 PostgreSQL 컨테이너(`speakup-phase2-qa`)와 전용 포트 15175, 18001~18003, 38463을 쓴다. 끝나면 Ctrl+C로 컨테이너와 임시 키를 정리한다. 운영 DB에 연결하지 않는다.

```sh
bash artifacts/phase2/tests/stack.sh
```

로컬 모델을 미리 깨워 둔다. 차가운 상태에서는 종합 분석이 시간 초과로 실패할 수 있다.

```sh
curl -s http://127.0.0.1:11434/api/generate -d '{"model":"qwen3:4b","prompt":"hi","stream":false,"keep_alive":"120m","options":{"num_predict":1}}' > /dev/null
```

## 2. 빌드

이전 단계 검사 중 일부(문제은행, 토익스피킹 여정, 전사 확인, 장애 주입, 화면 묶음)는 개발 서버가 아니라 18001에서 제공하는 **빌드 결과**를 연다. 웹 소스를 바꾼 뒤에는 회귀 검사 전에 다시 빌드한다.

```sh
(cd apps/web && npm run build) | tee artifacts/phase5.2/evidence/build.log
```

## 3. Phase 5.2 검사

두 번째 터미널에서 순서대로 실행한다. 검사 도중 웹 소스를 바꾸면 개발 서버가 페이지를 새로 고쳐 검사가 깨진다.

```sh
set -e
run() { bash artifacts/phase4.3/tests/run.sh "$@"; }
d=artifacts/phase5.2
run $d/tests/matrix.mjs       # 7개 크기 × 화면·상태 배치 검사 → evidence/matrix.log
run $d/tests/journey.mjs      # 실제 녹음과 로컬 분석으로 학습 여정 → evidence/journey.log, journey/
run $d/tests/legacy.mjs       # 이전 방식 오픽 저장 답변의 조회·복기와 호환 → evidence/legacy.log
bash $d/tests/regress.sh      # Phase 4.3 · 5 · 5.1 검증 재실행 → evidence/regression/
```

`run.sh`는 Playwright 위치를 `PLAYWRIGHT_MODULE`로 받는다. 위치가 다르면 `index.mjs`의 절대 경로를 지정한다. `matrix.mjs`와 `journey.mjs`는 인자로 일부만 실행할 수 있다(예: `matrix.mjs opic report`, `journey.mjs toeic`). `regress.sh`도 이름을 인자로 받는다(예: `regress.sh flow modes`). 복사본을 남기려면 `KEEP=1`을 붙인다.

`matrix.mjs`와 `capture.mjs`의 리포트 화면은 `.venv/phase52-<모드>.json`이 필요하다. 없으면 실제 파이프라인으로 세 모드를 한 번씩 녹화해 만든다.

```sh
run $d/tests/sessions.mjs     # 음성 · 카메라 · 아바타 각 16초, 로컬 분석 포함
```

`legacy.mjs`, `matrix.mjs`의 이전 방식 장면, `capture.mjs`의 `opic-legacy` 장면, `regress.sh`의 `screens`는 `.venv/phase52-legacy.json`이 필요하다. 기준 버전이 실제로 저장한 이전 방식 오픽 답변 세 개(분석한 답변 둘, 피드백 전 녹음 하나)다. 지금 소스는 이전 방식으로 녹음하지 않으므로 4번의 기준 버전 서버(15176)를 띄운 상태에서 만든다.

```sh
run $d/tests/legacy-seed.mjs  # b6305f3 화면에서 녹음하고 실제 분석 → .venv/phase52-legacy.json, evidence/legacy-seed.log
```

## 4. 전후 캡처

변경 전 화면은 Frontend V1 소스를 별도 폴더에 풀어 15176 포트로 띄운다. 계정 쿠키는 호스트 단위라 같은 임시 계정이 두 포트에서 모두 통한다.

```sh
mkdir -p /tmp/speakup-v1 && git archive b6305f3 apps/web | tar -x -C /tmp/speakup-v1
ln -s "$PWD/apps/web/node_modules" /tmp/speakup-v1/apps/web/node_modules
(cd /tmp/speakup-v1/apps/web && AUDIO_URL=http://127.0.0.1:18001 node_modules/.bin/vite --host 127.0.0.1 --port 15176 --strictPort)
```

```sh
run $d/tests/capture.mjs before   # → before/, evidence/capture-before.log
run $d/tests/capture.mjs after    # → after/, evidence/capture-after.log
node $d/tests/compare.mjs         # → compare.html
```

`capture.mjs`는 장면 이름의 앞부분을 인자로 받아 일부만 다시 찍는다. `compare.html`은 두 폴더에 같은 이름과 같은 크기로 있는 화면만 나란히 보여 준다. 바뀌지 않은 화면은 저장소에 넣지 않았다.

## 5. 바뀌지 않은 것 확인

```sh
git diff --stat b6305f3 -- services/        # 출력 없음: 서버, 문제은행, 평가 정책은 그대로
shasum -a 256 -c artifacts/phase5.1/evidence/frozen.sha256
```

두 번째 명령에서 `services/` 아래 파일은 모두 OK여야 한다. 웹의 복습 화면 파일 네 개(`review-guidance.ts`, `opic/review.ts`, `toeic/page.ts`, `toeic/progress.ts`)는 이번에 바꿨으므로 FAILED로 나오는 것이 맞다. 결과는 [frozen.log](evidence/frozen.log)에 있다.

## 검사 자료

- 토익스피킹과 오픽 화면은 [Phase 5.1의 실제 분석 결과](../phase5.1/evidence/final-after.jsonl)와 [합성 녹음](../phase5.1/evidence/final/)으로 계정을 채운다. 분석 응답을 꾸며내지 않는다.
- 학습 여정의 가상 마이크는 같은 합성 녹음을 Web Audio로 재생한다.
- 재합성은 하지 않는다. 음성 인식과 로컬 모델 출력, 처리 시간은 실행마다 조금 달라질 수 있다.
