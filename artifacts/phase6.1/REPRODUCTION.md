# 검증 재현

저장소 루트에서 실행한다. 검증용 서비스는 `127.0.0.1:28000`과 임시 DB를 쓴다. 학습 주소, 학습 DB, 학습용 Chrome 프로필에는 접근하지 않는다. 실제 카메라, 마이크, 스피커를 열지 않는다.

## 준비

```bash
bash artifacts/phase6/run/speakup.sh doctor check          # 호스트
bash artifacts/phase6/run/speakup.sh doctor check docker   # Docker
```

자유 연습 검사에 쓰는 한국어 합성 음성은 `faults.py`를 처음 실행할 때 macOS 음성 합성으로 `.venv/p61-ko.webm`에 만든다. 소리는 나지 않는다. 다른 검사보다 `faults.py`를 먼저 한 번 실행한다.

## 전체 흐름과 전사

```bash
bash artifacts/phase6/run/speakup.sh start check           # 또는: start check docker
.venv/bin/python artifacts/phase6.1/tests/probe.py http://127.0.0.1:28000
.venv/bin/python artifacts/phase6.1/tests/transcripts.py http://127.0.0.1:28000
bash artifacts/phase6/run/speakup.sh stop check
```

## 장애와 복구

아래 도구는 검증 서비스를 스스로 켜고 끈다. 하나씩 실행한다.

```bash
.venv/bin/python artifacts/phase6.1/tests/faults.py         # model stt db service
.venv/bin/python artifacts/phase6.1/tests/docker_faults.py

.venv/bin/python artifacts/phase6.1/tests/faults.py serve &  # "serving"이 나오면
bash artifacts/phase4.3/tests/run.sh artifacts/phase6.1/tests/recovery.mjs
```

## 성능

다른 작업을 멈추고 한 조건씩 실행한다. 조건마다 2~7분 걸린다.

```bash
.venv/bin/python artifacts/phase6.1/tests/bench.py host base      # host|docker, base|small|medium
```

## 안정성

```bash
# Phase 6과 같은 400회 반복, 약 11분
bash artifacts/phase6/run/speakup.sh start check
.venv/bin/python artifacts/phase6.1/tests/soak.py 8
bash artifacts/phase6/run/speakup.sh stop check

# 실제 화면에서 66분, 그중 12분은 유휴
bash artifacts/phase4.3/tests/run.sh artifacts/phase6.1/tests/session.mjs 66 12
```

## Phase 5.2 회귀 검사 21종

```bash
bash artifacts/phase2/tests/stack.sh &       # 임시 서버와 DB. 준비될 때까지 기다린다
bash artifacts/phase5.2/tests/regress.sh
```

`regress.sh`는 기록을 `artifacts/phase5.2/evidence/regression/`에 쓴다. 이번 결과는 이전 기록을 덮지 않도록 기록 위치만 바꾼 사본으로 실행해 [evidence/regression/](evidence/regression/)에 남겼다.

Playwright와 Chromium은 이전 단계에서 쓰던 것을 그대로 쓴다. 위치는 [run.sh](../phase4.3/tests/run.sh)에 있다.
