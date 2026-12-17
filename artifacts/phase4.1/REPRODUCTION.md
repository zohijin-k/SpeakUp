# 검증 환경과 재실행

[기존 환경](../phase4/REPRODUCTION.md)에 맞춰 프로젝트 루트에서 실행한다. 로컬 Apple M2, CPU 8개, 메모리 16 GiB, Python 3.11, faster-whisper 1.2.1, CPU int8, 언어 en, word timestamps, VAD 최소 침묵 500ms, 기본 beam 5를 사용했다. 오디오 재생과 실제 입력 장치는 사용하지 않는다. 웹 테스트는 [무음 실행기](../phase1.1/tests/silent.mjs)의 Chrome 헤드리스, 가짜 미디어 장치, 스피커 음소거, 합성 API 대체를 모두 유지한다. K.wav와 phase3.wav도 이전 단계에서 합성한 시험용 파일이다.

## 원고와 모델

[기존 검증 코드](../phase4/tests/local.py)는 오디오를 임시 폴더에서만 만들었다. 따라서 기존 데이터에 대해서는 [보관된 전사](../phase4/evidence/local.json)로 오류를 분류하고 [같은 텍스트 재검사](evidence/recheck.log)를 수행했다. 단어별 시각과 확률을 새로 꾸며서 과거 상태를 바꾸지 않는다.

음성 비교는 기존 원고 55개와 신규 15개를 Piper LJ Speech로 합성했다. [검증 스크립트](tests/bench.py)가 파일이 없는 경우만 만들고 모든 모델이 같은 WebM을 읽는다. 재합성은 비결정적이다. 이 실행의 원본 파일은 로컬 .venv/q41에만 남겼다. 결과 파일에 담긴 SHA-256이 모두 일치해야 집계된다. 복제 환경에서 새로 합성하면 한 실행 안에서만 비교한다. 마이크와 외부 음성 API를 쓰지 않는다.

기존 base 캐시와 [small](https://huggingface.co/Systran/faster-whisper-small), [medium](https://huggingface.co/Systran/faster-whisper-medium)의 config.json, tokenizer.json, vocabulary.txt, model.bin을 각각 .venv/q41/small 및 .venv/q41/medium 아래에 준비한다. [리비전과 model.bin SHA-256](evidence/models.log)을 기록했다. 디스크 여유를 위해 이번에 받은 임시 모델 가중치는 로딩 및 해시 확인 후 정리했다. 사용자 캐시는 변경하지 않았다.

```sh
export PATH="$PWD/.venv/bin:$PATH" PYTHONPATH="$PWD/.venv/toeic-tts:$PWD"
export HF_HUB_OFFLINE=1 NUMBA_CACHE_DIR="$PWD/.venv/numba"
export PLAYWRIGHT_MODULE="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs"
d=artifacts/phase4.1
base=.venv/q41/before
mkdir -p "$base/static"
git archive 13fa66a services/audio-pipeline/app | tar -x -C "$base" --strip-components=3
python "$d/tests/bench.py" make
python "$d/tests/bench.py" before base "$base"
python "$d/tests/bench.py" small small "$base"
python "$d/tests/bench.py" medium medium "$base"
python "$d/tests/bench.py" paired base "$base"
python "$d/tests/bench.py" after base
python "$d/tests/score.py" before small medium paired after
python "$d/tests/tables.py"
```

모델별로 별도 프로세스에서 첫 번째 입력으로 한 번 예열한 뒤 70건을 순차 실행했다. 로컬 TestClient로 계정 조회만 대체했다. 시간은 WebM 제출에서 응답 파싱까지의 경과 시간이다. FFmpeg 디코딩, 음향 측정, STT, 규칙 평가를 포함한다. 초기 모델 로딩, 합성, UI 대기열, 실제 네트워크 시간은 제외한다. 메모리는 macOS 프로세스 누적 최대 RSS이므로 모델 가중치만의 크기와 다르다. p95는 오름차순 95% 올림 순번이다. before, small, medium 측정 일부가 브라우저 검사와 겹쳤고 특히 medium에 긴 지연이 있었다. 절대 속도나 작은 지연 차이를 일반화할 수 없다. 변경 전후 비교를 위해 마지막에 base를 같은 순서로 두 번 더 실행했다.

## 집계 방법

- [score.py](tests/score.py)는 평가 전용이다. 소문자화와 구두점 제거 후 0~20과 30의 영단어·숫자, 숫자 서수 접미사와 월에 붙은 일정표 날짜 서수, 정시 표기 일부를 통일한다. 축약형 내부의 따옴표는 보존한다. WER는 Levenshtein 대체·삭제·삽입 합계를 원고 전체 단어 수로 나눈 값이다. 반복 생략도 삭제로 센다.
- 삽입은 불필요한 단어 생성의 대리 지표다. 숫자 쪼개짐도 포함하므로 의미상 환각 수와 구별한다. 문장 누락은 정렬상 원고 한 문장의 모든 단어가 삭제된 경우다. 전부 다른 단어로 대체된 문장은 포함하지 않는다.
- 주요 정보는 원고별로 지정한 핵심 구절 184개의 연속 일치율이다. 표현 순서, 시간·행사 짝, 부정 변화와 문법은 별도 사례로 대조한다. 키 구절 목록은 STT나 서비스에 전달하지 않는다. 문장이나 핵심 구절 일부의 일치가 의미 보존 전체를 보증하지 않는다.
- 원고상 분석 가능한 입력은 68건이다. 음성으로 남긴 문법 오류와 짧은 구절도 포함한다. 연결어 하나와 무음은 보류가 적절하다. ‘전체’는 모든 문장이 전사 근거를 통과했다는 상태다. 주제에 맞는 답변이나 정확한 전사와 따로 센다. exact_hold는 원고와 정규화 후 일치한 유효 답변 중 일부 또는 전부 보류된 수, diff_hold는 전사가 다른 유효 답변 중 같은 상태의 수다.
- 문법 정답은 원문 전체를 의도한 교정본과 비교한다. 올바른 문장에 필수 교정을 적용한 비율을 오교정률로 센다. 선택적 문체 제안은 제외한다. 잘못된 단서 충족 검사는 사전에 필수 항목이 없거나 상충하는 문장을 넣고 coverage가 참인 건수를 센다. 이 검사는 피드백 전체의 사실성을 보증하지 않는다.

## 규칙 및 UI

```sh
python artifacts/phase4/tests/engine.py
python artifacts/phase4/tests/recheck.py
python artifacts/phase3/tests/engine.py
python artifacts/phase3/tests/retry.py
python "$d/tests/evidence.py"
python "$d/tests/quality.py" "$base"
python "$d/tests/quality.py"
python "$d/tests/holdout.py" "$base"
python "$d/tests/holdout.py"
python "$d/tests/agent.py" after
(cd apps/web && npm run build)
bash artifacts/phase2/tests/stack.sh
```

별도 터미널에서 같은 환경 변수를 설정한 후 실행한다. PostgreSQL은 테스트 전용 임시 컨테이너를 사용한다. 서버 스택 종료 시 테스트 DB를 버린다. 기존 앱 계정으로 연결하지 않는다.

```sh
node "$d/tests/ui.mjs"
node "$d/tests/race.mjs" after
node "$d/tests/immediate.mjs"
bash "$d/tests/regress.sh" journey faults layout confirm
bash "$d/tests/legacy.sh" static boundaries failures modes
```

화면 검증은 임시 DB를 쓰는 QA 서버 18001에서 빌드된 파일을 연다. 일반 연습 서버의 18002, 18003 포트를 기존 앱이 사용 중이면 QA용 `artifacts/phase1.1/tests/serve.sh` 사본에서 해당 포트를 URL과 실행 인자 양쪽 모두 18102, 18103으로 바꾸고 스택 스크립트 사본에서 그 경로를 사용한다. 포트가 겹치면 두 서버가 서로 다른 DB를 사용해 일반 연습 시작 요청에서 401이 발생한다. 기존 화면 300건은 `artifacts/phase3/tests/layout.mjs`에서 캡처 저장 경로만 별도로 지정해 실행했다.

이전 오류 재현에는 13fa66a의 별도 작업 폴더에 tests/agent.py, tests/race.mjs를 같은 상대 경로로 복사하고 이전 코드를 빌드해 서버를 시작한다. 각 스크립트에 before를 넘긴다. agent.py는 부적합한 응답을 두 번 주입한다. 실제 로컬 응답은 비결정적이다. race.mjs는 해시 계산 직후 종료 버튼을 누르며 0ms 또는 150ms 뒤 실제 fetch로 진입한다. 세 번째 조건은 녹음 도중 1.35초에 종료한다. 같은 항목의 응답을 미리 기다리지 않는다. 모델 실행 중 코드를 수정하면 Vite가 브라우저를 다시 로드하므로 테스트와 분리한다.
