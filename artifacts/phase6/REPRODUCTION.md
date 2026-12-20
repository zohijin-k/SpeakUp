# 실행과 재현

모든 명령은 저장소 루트에서 실행한다.

## 준비물

| 항목 | 확인 |
|---|---|
| Python 가상 환경 `.venv` | `.venv/bin/uvicorn`이 있어야 한다 |
| 웹 의존성 | `apps/web/node_modules`. 없으면 `cd apps/web && npm ci` |
| Docker Desktop | PostgreSQL 컨테이너용 |
| Ollama와 `qwen3:4b` | `ollama pull qwen3:4b` |
| Whisper base | Hugging Face 로컬 캐시에 있어야 한다. 서비스는 오프라인 모드로 뜬다 |

실행 스크립트가 시작할 때 위 항목을 검사하고, 빠진 것이 있으면 무엇이 없는지 알려 주고 멈춘다.

## 학습 서버

```bash
bash artifacts/phase6/run/speakup.sh start     # 켜기
bash artifacts/phase6/run/speakup.sh status    # 상태
bash artifacts/phase6/run/speakup.sh stop      # 끄기. 계정, 기록, 녹음은 남는다
```

| 주소 | 용도 |
|---|---|
| `http://127.0.0.1:8000/` | SpeakUp |
| `http://127.0.0.1:8000/phase6-export.html` | 검증에 쓸 답변 내보내기 |
| `http://127.0.0.1:8090/` | 검증 도구: 원본 전사, 평가 검토, 세션 기록, 삭제 |

- 항상 `http://127.0.0.1:8000/` 그대로, 같은 Chrome 프로필로 연다. 주소나 프로필이 바뀌면 브라우저가 다른 저장소를 써서 이전 녹음이 보이지 않는다.
- 계정은 기존 PostgreSQL(`docker compose`의 `postgres`, 볼륨 `speakup_postgres-data`)을 쓴다. 꺼져 있으면 스크립트가 그 서비스만 켠다.
- 서비스는 `127.0.0.1`에만 열린다. Whisper base, Ollama `qwen3:4b`로 동작하고 유료 API 키 환경 변수는 지운 채로 뜬다.
- 검증 자료는 `~/SpeakUp-private/phase6`에 쌓인다. 다른 위치를 쓰려면 `SPEAKUP_PRIVATE=/경로`를 앞에 붙인다.
- 로그는 `~/SpeakUp-private/phase6/run/*.log`에 있다.

## 세션 뒤 분석

원본 전사를 저장한 답변에 대해 실행한다. 모두 이 컴퓨터 안에서 돈다.

```bash
D=~/SpeakUp-private/phase6
for m in base small medium; do .venv/bin/python artifacts/phase6/tools/stt.py --data $D --model $m; done
.venv/bin/python artifacts/phase6/tools/evaluate.py --data $D     # 평가 검토지 생성 → 검증 도구에서 검토
.venv/bin/python artifacts/phase6/tools/report.py --data $D       # 건수 집계 출력
```

- `stt.py`는 이미 처리한 녹음을 건너뛴다. 다시 돌리려면 `--redo`.
- `evaluate.py`는 Ollama가 켜져 있어야 한다(오픽).
- `report.py`는 건수만 출력한다. 전사, 녹음, 계정은 출력하지 않는다. 공개 문서에는 이 출력에서 옮긴 수치만 적는다.

small과 medium은 비교에만 쓰며 `.venv/q51/<모델>/model.bin`에 있어야 한다. Phase 4.1에서 고정한 리비전과 해시다.

```bash
for pair in small:536b0662742c02347bc0e980a01041f333bce120 medium:08e178d48790749d25932bbc082711ddcfdfbc4f; do
  m=${pair%%:*}; rev=${pair#*:}; mkdir -p .venv/q51/$m
  for f in config.json tokenizer.json vocabulary.txt model.bin; do
    curl -L -o .venv/q51/$m/$f https://huggingface.co/Systran/faster-whisper-$m/resolve/$rev/$f
  done
  shasum -a 256 .venv/q51/$m/model.bin
done
# small  3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671
# medium 9b45e1009dcc4ab601eff815b61d80e60ce3fd8c74c1a14f4a282258286b51ae
```

## 자료 삭제

```bash
rm -rf ~/SpeakUp-private/phase6        # 검증용 복사본 전체. 또는 검증 도구의 “삭제”
```

SpeakUp 안의 기록은 지워지지 않는다. 지우는 방법은 [README](README.md#자료-보관과-삭제)에 있다.

## 개발 검증 재현

가상 장치와 무음으로만 돈다. 학습 서버와 주소, DB, 자료 폴더가 다르다.

```bash
bash artifacts/phase6/run/speakup.sh start check
bash artifacts/phase4.3/tests/run.sh artifacts/phase6/tests/pipeline.mjs   # 전체 흐름. 약 3분
.venv/bin/python artifacts/phase6/tests/probe.py http://127.0.0.1:28000      # 가입, 로그인, 검토, 음성 분석
.venv/bin/python artifacts/phase6/tests/soak.py 8                            # 반복 사용. 약 12분
bash artifacts/phase6/run/speakup.sh stop check
```

- `pipeline.mjs`는 검증 자료 폴더(`.venv/phase6-check`)가 비어 있어야 시작한다. 28000과 28090 이외의 주소로 가는 요청은 막는다.
- 합성 음성은 Phase 5.1의 표본(`artifacts/phase5.1/evidence/final`)이다.
- 결과는 `evidence/pipeline.log`와 `evidence/soak.log`에 있다.

## 기본 Docker Compose 확인 재현

사용자의 컨테이너와 볼륨을 건드리지 않도록 다른 프로젝트 이름으로 띄운다. `compose.verify.yml`은 컨테이너 이름과 공개 포트만 바꾼다. 이미지, 환경 변수 기본값, 명령은 `docker-compose.yml` 그대로다.

```bash
c() { docker compose -p speakup-p6 -f docker-compose.yml -f artifacts/phase6/run/compose.verify.yml "$@"; }
c up -d --build postgres audio aggregator coach      # 첫 시작은 Whisper medium 1.5GB를 내려받는다
.venv/bin/python artifacts/phase6/tests/probe.py http://127.0.0.1:28100
docker exec speakup-p6-audio python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:11434/api/tags', timeout=5)"
c down -v && docker rmi speakup-p6-audio speakup-p6-coach speakup-p6-aggregator
```

기록은 [evidence/docker.log](evidence/docker.log)에 있다. 이미지 약 2.7GB와 모델 1.5GB의 디스크 여유가 필요하다.

## 파일

| 경로 | 내용 |
|---|---|
| `run/speakup.sh` | 학습 서버와 검증 서버의 시작, 종료, 재시작, 상태 |
| `run/compose.verify.yml` | 기본 Compose를 격리해 띄우기 위한 이름과 포트 |
| `tools/export.html` | 내보내기 화면. 브라우저 저장소를 읽기만 한다 |
| `tools/desk.py`, `tools/desk.html` | 검증 도구. `127.0.0.1`에서만 응답한다 |
| `tools/stt.py` | 모델별 전사와 분석 |
| `tools/evaluate.py` | 평가 검토지 생성 |
| `tools/report.py` | 건수 집계 |
| `tests/pipeline.mjs`, `tests/probe.py`, `tests/soak.py` | 개발 검증 |

내보내기 화면은 제품에 넣지 않았다. 실행 스크립트가 시작할 때 빌드 출력 폴더(git이 무시하는 `services/audio-pipeline/app/static`)에 복사한다.
