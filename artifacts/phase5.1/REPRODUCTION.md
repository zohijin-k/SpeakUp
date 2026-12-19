# 무음 재현 절차

[Phase 5 환경](../phase5/REPRODUCTION.md)과 같은 로컬 도구 및 [Phase 4.1에서 저장한 70개 WebM](../phase4.1/REPRODUCTION.md)을 사용한다. 이 저장소 루트 기준으로 별도 작업 사본에서 실행한다. 검사기는 같은 이름의 증거를 덮어쓴다. 실장치로 대체하거나 실제 사용자 DB에 연결하지 않는다.

## 준비

```sh
set -e
export PATH="$PWD/.venv/bin:$PATH" PYTHONPATH="$PWD" HF_HUB_OFFLINE=1
export NUMBA_CACHE_DIR="$PWD/.venv/numba" WHISPER_MODEL=base STT_PROVIDER=local
d=artifacts/phase5.1
e=$d/evidence
mkdir -p .venv/q51/baseline/static
git archive 743e382 services/audio-pipeline/app | tar -x -C .venv/q51/baseline --strip-components=3
shasum -a 256 -c "$e/design.sha256"
shasum -a 256 -c "$e/frozen.sha256"
bash "$d/tests/check.sh"
(cd apps/web && npm run build)
```

기존 .venv/q41 음성이 없다면 과거와 동일한 70건의 해시 검사는 재현할 수 없다. 이전 자료를 다시 합성해 과거 해시로 간주하지 않는다. 현재 커밋에는 새로 합성한 [모델용 20건](evidence/probes/)과 [최종 50건](evidence/final/)이 있다. 생성기는 해당 파일이 없는 경우에만 `PYTHONPATH=.venv/toeic-tts python artifacts/phase5.1/tests/make.py final` 또는 마지막 인자를 probes로 실행한다. 재합성은 비결정적이다.

## 모델

[모델과 라이선스](MODEL_COMPARISON.md)를 확인한다. base는 기존 오프라인 캐시다. [이전 모델 해시와 리비전](../phase4.1/evidence/models.log)에 맞는 faster-whisper의 config.json, vocabulary.txt, tokenizer.json, model.bin을 .venv/q51/small과 .venv/q51/medium에 각각 둔다. 실측한 비상업 연구용 공개 자료는 .venv/q51의 LICENSE, HJK.zip, HKK.zip이다. 공개 입력에 대한 사용 권한과 자료가 없으면 public 실행은 생략하고 기존 집계를 참조한다.

```sh
shasum -a 256 -c "$e/public.sha256"
for sample in probes public; do
  for model in base small medium; do
    python "$d/tests/models.py" "$sample" "$model" > "$e/$sample-$model.log"
  done
done
python "$d/tests/compare_models.py" > "$e/models.log"
```

## 전후 비교

Ollama의 qwen3:4b가 127.0.0.1:11434에서 동작해야 한다. TestClient의 계정 조회를 대체하며 음성·텍스트는 실제 로컬 분석 경로를 쓴다. 로컬 모델 예열 뒤 같은 순서로 제출한다. 각 실행은 별도 프로세스다. `score.py`는 표본 ID, 원고, 기대값과 파일 해시를 전후로 대조한다. 실행 결과와 무관하게 사전 기준을 유지한다.

```sh
for part in toeic opic final; do
  for version in before after; do
    python "$d/tests/run.py" "$version" "$part"
    python "$d/tests/score.py" "$part" "$version" > "$e/$part-$version.log"
  done
done
```

각 JSONL의 auto는 음성 응답과 처리 초, review는 원문 검토 결과다. auto.review는 새 전사 신뢰 상태와 구간이다. 각 TSV의 audio와 text는 기대값과 대조한 실제 판단이다. 오픽은 12가 두 과제 모두, 1 또는 2는 한 과제, -는 인용 없음이다. 토익스피킹은 yes·no·? 순으로 충족·미충족·보류를 나타낸다. NA는 해당 자료에 사전 라벨이 없다는 뜻이다.

## 브라우저 회귀

첫 터미널에서 `bash artifacts/phase2/tests/stack.sh`로 전용 포트와 임시 PostgreSQL을 준비한다. 두 번째 터미널에서 위 환경 변수를 설정한 뒤 아래 명령을 실행한다. 완료 후 첫 터미널에 Ctrl+C를 보내 전용 DB와 임시 키를 정리한다.

```sh
bash artifacts/phase5.1/tests/regress.sh
```

[브라우저 실행기](../phase1.1/tests/silent.mjs)의 가상 입력과 음소거를 유지한다. [회귀 실행기](tests/regress.sh)는 이전 단계 결과를 보존하기 위해 출력 경로를 바꾼 복사본을 실행한다. legacy 또는 opic 인자로 한 묶음만 다시 검사할 수 있다. 홈·인증·자유 연습·토익스피킹·배치 검사는 Phase 4.3의 기존 시나리오를 사용한다. 오픽은 단축 모의고사와 별도 장애 주입을 실행한다. 검사 도중 웹 소스를 바꾸면 페이지가 다시 열릴 수 있다.

## 결과 대조

```sh
python "$d/tests/gate.py" > "$e/gate.log"
python "$d/tests/audit.py" > "$e/audit.jsonl"
```

두 번째 검사는 자동 또는 확인 판단이 기대와 어긋난 항목을 고른다. 전사 문구를 수정하지 않고 모델에 검토를 요청한다. 원 음성의 기준 결과를 덮어쓰지 않는다. 각 행의 abc가 자동 분석, 자동 문구 검토, 원문 검토 순서다. 앞선 개발 검사 도중에만 존재한 반복 인식 경고 보완 전의 집계는 별도 보존했다. 새 실행에서 지연 시간과 모델 출력이 달라질 수 있다.

추가 토익스피킹 비교 검사는 같은 임시 스택에서 `bash artifacts/phase4.3/tests/run.sh artifacts/phase5.1/tests/compare.mjs`로 실행한다. [자료](evidence/final-after.jsonl) 중 t09와 t20을 사용한다. 실제 검증에서는 legacy와 opic을 별도 프로세스로 실행했다. local API 계측과 화면 클릭 시간은 측정 지점과 동시 부하가 달라 분리해서 해석한다.
