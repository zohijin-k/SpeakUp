# 무음 검증 재현

[Phase 2 가상 장치 환경](../phase2/REPRODUCTION.md)과 [Phase 3 재현 안내](../phase3/README.md)의 로컬 테스트용 WebM, WAV, Y4M, 얼굴 추적 모델, Chrome, Playwright, Ollama와 Whisper base 캐시를 준비한다. 실제 장치를 쓰는 브라우저에서 녹음 버튼을 누를 필요가 없다. 스크립트는 모두 기존 `silent.mjs`의 가상 입력과 음소거를 사용한다.

## 격리 서버

저장소 루트에서 프런트엔드를 빌드하고 임시 PostgreSQL과 로컬 서비스를 시작한다. 서버를 종료하면 테스트 DB도 지워진다. 기존 사용자 데이터베이스에 연결하지 않는다.

```sh
(cd apps/web && npm run build)
bash artifacts/phase2/tests/stack.sh
```

별도 터미널에서 다음 명령을 실행한다. 로그는 실행별로 보관한다. `PLAYWRIGHT_MODULE`은 설치 경로에 맞춘다.

```sh
export PATH="$PWD/.venv/bin:$PATH" PYTHONPATH="$PWD" HF_HUB_OFFLINE=1 NUMBA_CACHE_DIR="$PWD/.venv/numba"
export PLAYWRIGHT_MODULE="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs"
d=artifacts/phase4
ruff check --select E9,F63,F7,F82 services packages
python -m compileall -q services packages
python "$d/tests/engine.py"
python "$d/tests/manifest.py"
python "$d/tests/audio.py"
node "$d/tests/journey.mjs"
node "$d/tests/layout.mjs"
node "$d/tests/faults.mjs"
node "$d/tests/confirm.mjs"
node "$d/tests/live.mjs"
bash "$d/tests/regress.sh"
```

- `engine.py`는 브라우저 모의 분석에 필요한 .venv/phase4-fixtures.json을 만든다. `journey.mjs`는 시험 순서를 유지하면서 시간과 분석 응답을 대체한다. `live.mjs`는 가속 없이 1회 전체를 검사하므로 분석 시간을 포함해 십여 분 이상 소요된다. 가상 마이크는 동일한 테스트 영어 음성을 반복한다. 녹음 경계와 저장을 검사할 목적으로 사용하는 음성이다.
- `confirm.mjs`는 15초 실제 녹음 뒤 별도의 사용자 전사 입력을 모사한다. 검증 중에는 진행 중인 실시간 모의고사를 유지하기 위해 갱신된 로컬 서버를 18004에도 띄워 `TOEIC_TEST_URL=http://127.0.0.1:18004/`을 지정했다. 최종 코드로 처음부터 실행할 때는 기본 18001을 사용한다.
- `regress.sh`는 이전 Phase의 스크립트를 재사용한다. 기존 산출물에 덮어쓰지 않도록 런타임 파일은 .run 아래에 분리한다. 가상 카메라와 가상 마이크 동작, 업로드 해시, 마이크와 아바타 경계, 에이전트, 오픽, 기존 화면을 확인한다. 로컬 모델이 규칙을 통과하지 못할 때의 실패와 재시도는 결과 보고서에 따로 기록했다.

## 음성 파일을 이용한 로컬 엔진 검사

Piper TTS 1.9.2와 [LJ Speech 모델](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/ljspeech/medium)의 ONNX 및 설정 파일을 로컬에 준비한다. 검증 환경에서는 .venv/toeic-tts 아래 Python 패키지와 .venv/lj.onnx, .venv/lj.onnx.json을 사용했다. 파일 합성 과정에서 소리를 출력하지 않는다.

```sh
export PYTHONPATH="$PWD/.venv/toeic-tts:$PWD"
python "$d/tests/local.py"
python "$d/tests/recheck.py"
```

`local.py`는 매번 새로운 합성 음성을 생성하므로 전사와 보류 건수는 달라질 수 있다. 테스트 계정만 대체하고 실제 오디오 디코딩, 로컬 Whisper, 음성 측정과 HTTP 처리 코드를 거친다. `recheck.py`는 저장된 결과 중 신뢰도 검증을 통과한 전사만 다시 대조한다. `narrate.py`와 `diction.py`는 배포 음원을 새로 만드는 제작용이며 실행 시 기존 MP3를 교체한다. 일반 테스트에서는 실행하지 않는다.
