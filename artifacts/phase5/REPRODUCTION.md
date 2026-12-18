# 재현 절차

저장소 루트에서 실행한다. 기존 증거 파일을 보존하려면 별도 사본을 사용한다. [Phase 4.3 환경 준비](../phase4.3/REPRODUCTION.md)의 도구와 로컬 자산이 필요하다. 이 검증은 macOS, Node 26, Python 3.11, Chrome, Docker PostgreSQL, 기존 가상 환경, 로컬 Whisper base와 Ollama qwen3:4b를 사용했다. Node는 타입 제거를 지원해야 한다. 음성 입력은 합성 파일이고 브라우저는 [무음 실행기](../phase1.1/tests/silent.mjs)의 가상 장치와 음소거 옵션을 사용한다. 실제 장치로 대체하지 않는다.

## 파일 검사

```sh
set -e
export PATH="$PWD/.venv/bin:$PATH" PYTHONPATH="$PWD" HF_HUB_OFFLINE=1 NUMBA_CACHE_DIR="$PWD/.venv/numba"
d=artifacts/phase5
(cd apps/web && npm run build)
node "$d/tests/generate.mjs"
python "$d/tests/audio.py"
python "$d/tests/evidence.py"
python artifacts/phase3/tests/retry.py
python artifacts/phase4/tests/engine.py
ruff check services/audio-pipeline/app/opic*.py "$d"/tests/*.py
git diff --check
```

[카탈로그](QUESTION_BANK.json)는 아래 명령으로 추출한다. 실제 질문 MP3는 웹 앱에 포함돼 있다. 음원 재생성은 로컬 Piper 패키지와 .venv/lj.onnx 모델이 있는 경우에만 필요하다. 합성 시 음성을 재생하지 않는다.

```sh
PYTHONPATH=services/audio-pipeline/app .venv/bin/python -c 'import opic_bank,json; print(json.dumps(list(opic_bank.BANK.values()),indent=2,ensure_ascii=False))' > artifacts/phase5/QUESTION_BANK.json
PYTHONPATH=.venv/toeic-tts .venv/bin/python artifacts/phase5/tests/narrate.py
```

## 일회용 스택

첫 터미널에서 아래 명령을 실행한다. 사용자 DB와 분리된 임시 컨테이너와 테스트용 포트를 사용한다. 종료할 때 Ctrl+C로 임시 키와 컨테이너를 정리한다. 실제 운영 DB를 연결하지 않는다. 15175와 18001~18003, 38463 포트가 필요하다.

```sh
bash artifacts/phase2/tests/stack.sh
```

두 번째 터미널에서 다음 검사를 순차 실행한다. 실행 중 웹 소스 변경은 개발 서버 탭을 자동으로 새로고침할 수 있다. Playwright 위치가 다르면 PLAYWRIGHT_MODULE에 index.mjs 절대 경로를 지정한다.

```sh
set -e
d=artifacts/phase5
for test in privacy journey loop; do
  bash artifacts/phase4.3/tests/run.sh "$d/tests/$test.mjs"
done
.venv/bin/python "$d/tests/languages.py"
PYTHONPATH=.venv/toeic-tts .venv/bin/python "$d/tests/quality.py" > "$d/evidence/quality.log"
QA_HOLDOUT=1 PYTHONPATH=.venv/toeic-tts .venv/bin/python "$d/tests/quality.py" > "$d/evidence/holdout.log"
.venv/bin/python "$d/tests/metrics.py"
bash "$d/tests/regress.sh"
```

quality.py는 고정한 [합성 입력](evidence/synthetic/)을 우선 사용한다. 서버 응답은 모의하지 않는다. 중간 버전과 비교하는 metrics.py는 저장된 이전 로그도 읽는다. 40분 실행 중 서버 코드를 별도 프로세스에서 확인할 때는 recheck.sh로 같은 임시 DB에 18004 포트를 연결했다. 회귀 검사기는 Phase 4.3 출력 위치를 qa- 임시 폴더로 바꾸고 과거 오픽 두 문항에 한해 legacy 진입점을 사용한다. 각 검사 결과의 PASS 또는 FAILED를 확인한다.

## 실제 시간 검사

아래 두 검사는 각각 실제로 40분이 걸린다. 별도 터미널에서 동시에 실행할 수 있다. 첫째는 시계 단위 검사다. 둘째는 빌드한 18001 웹 화면에서 12문항을 진행한다. 질문 청취와 마지막 시간 만료를 포함하며 학습자의 자연스러운 답변 분포를 시험하는 용도는 아니다.

```sh
node artifacts/phase5/tests/realtime.mjs
caffeinate -i bash artifacts/phase4.3/tests/run.sh artifacts/phase5/tests/journey.mjs --real
```

실제 시험 구성은 기록의 questions 사본에서 그대로 확인한다. 선택 알고리즘을 검증하려면 같은 버전의 bank와 level, seed, survey, recent를 plan 함수에 전달하고 7개 결과와 delta로 다시 호출한다. 비동의 설문은 재계산에 사용할 수 없다. 1,200회 검사는 고정 시드를 쓴다.

## 평가 결과 비교

- quality.log 35건과 holdout.log 15건은 마지막 코드의 동일 입력 재검사다. 합성본 최초 생성에는 Piper가 필요하며 현재 검사기에서도 해당 패키지와 모델을 불러온다. 50개 저장 파일이 있을 때는 파일의 바이트를 우선한다. 전체 HTTP 요청은 음성 50회, 원문 검토 50회다.
- [최초 별도 평가](evidence/holdout-frozen.log)는 [당시의 해시](evidence/frozen.sha256) 기준이며 후속 변경은 [차이 파일](evidence/after-holdout.diff) 하나다. 원래 코드 대조가 필요하면 별도 작업 사본의 services/audio-pipeline/app에서 patch -R -p1로 차이를 역적용한 후 저장소 루트에서 shasum -a 256 -c artifacts/phase5/evidence/frozen.sha256으로 확인한다. 현재 작업본은 그대로 둔다.
- 이전 회차의 합성은 재합성 때 음색과 전사가 일부 달라질 수 있다. 고정 입력 이전의 수치를 모델 성능의 직접적인 전후 비교에 사용하지 않는다.

## 마무리 재검사

저장된 증거만 확인하려면 아래 명령을 사용한다. report.py는 저장된 50개 입력 파일의 해시와 앞선 실행과의 일치 여부를 확인하고 [문항별 표](ITEM_ANALYSIS.md)를 재생성한다. 관찰 문구와 검증 조건은 해당 회차에 맞춰 작성했다. 모델 결과가 달라지면 차이를 검토해야 한다.

```sh
.venv/bin/python artifacts/phase5/tests/report.py
```

실제 결과를 다시 얻을 때에는 별도 작업 사본에서 위 일회용 스택과 로컬 모델을 가동한 뒤 다음 순서로 실행한다. paired.py는 기존 quality.log와 holdout.log를 읽고 pairs.jsonl을 새로 쓴다. 답변당 음성 1회와 검토 2회를 요청한다. confirm-recovery.mjs는 그 결과로 부분·보류 사례를 고르고 합성 녹음만 브라우저에 심은 뒤 실제 분석과 확인 절차를 다시 실행한다. 검토 요청 1회만 503으로 대체한다. empty-retry.mjs는 8번 문항에서 녹음 조각이 전달되지 않는 상황을 한 번 주입한다.

```sh
set -e
d=artifacts/phase5
.venv/bin/python "$d/tests/paired.py" > "$d/evidence/paired.log"
.venv/bin/python "$d/tests/report.py"
for test in confirm-recovery empty-retry; do
  bash artifacts/phase4.3/tests/run.sh "$d/tests/$test.mjs" > "$d/evidence/$test.log" 2>&1
done
```

장시간 검사에서는 macOS의 caffeinate -i를 해당 명령에만 적용했다. 기본 절전 설정은 변경하지 않는다. 재실행은 1~11번을 165초 간격으로 진행하되 지연 때도 최소 2.5초를 녹음한다. 저장 후 다음 문항 또는 재조정 화면 도착을 확인한다. 마지막 녹음은 사용자가 종료하지 않고 시계 만료를 기다린다. finish 배열은 종료 사유, 답변 수, 난이도 변화, 녹음별 소요 밀리초, 건너뛰기 및 사전 분석 없음, 녹음별 메타데이터, 복습에서 읽은 총 경과 밀리초 순서다. 전체 성공 여부는 마지막 PASS까지 확인한다.

전원 이벤트는 pmset -g log 중 해당 시간대의 Sleep, DarkWake, Wake만 대조했다. 첫 실패 로그의 로컬 작업 경로와 빌드 로그의 색상 제어 문자는 정리했다. 임시 QA 폴더의 이름과 실행 시각, 선택 문항, 처리 시간, 모델 응답은 재실행마다 달라질 수 있다.
