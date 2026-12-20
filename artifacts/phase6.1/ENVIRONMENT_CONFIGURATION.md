# 실행 환경과 설정

## 실행 방식

| | 호스트 (기본) | Docker |
|---|---|---|
| 명령 | `speakup.sh start` | `speakup.sh start learn docker` |
| 주소 | `http://127.0.0.1:8000/` | 같음 |
| 계정 DB | Docker 볼륨 `speakup_postgres-data` | 같음 |
| 녹음 | 그 주소를 연 Chrome 프로필 | 같음 |
| 서비스 | 이 컴퓨터의 프로세스 네 개 | 컨테이너 세 개와 검증 도구 프로세스 |
| 필요한 것 | `.venv`, Node(빌드할 때), Docker(DB), Ollama | Node(빌드할 때), Docker, Ollama |
| 검증 이력 | Phase 4.1부터 | Phase 6.1부터 |

두 방식은 동시에 켤 수 없다. 바꾸려면 `stop` 뒤 다른 방식으로 `start` 한다. 기록은 같은 DB와 같은 주소를 쓰므로 이어진다.

## 설정

실행 스크립트에는 앞에 붙여 쓴다. 예: `SPEAKUP_WHISPER=small bash artifacts/phase6/run/speakup.sh start`

| 실행 스크립트 | 서비스 환경변수 | 스크립트 기본값 | `docker compose up` 기본값 |
|---|---|---|---|
| `SPEAKUP_WHISPER` | `WHISPER_MODEL` | `base` | `medium` |
| `SPEAKUP_WHISPER_KO` (한국어 답변의 최종 분석, 호스트 실행만) | `WHISPER_KO_MODEL` | `small`. `SPEAKUP_WHISPER`를 올리면 그 값 | 없음. `WHISPER_MODEL`과 같음 |
| `SPEAKUP_REVIEW_MODEL` | `OLLAMA_REVIEW_MODEL` | `qwen3:4b` | `qwen3:4b` |
| `SPEAKUP_COACH_MODEL` | `OLLAMA_MODEL` | `qwen3:4b` | `gemma3:4b` |
| `SPEAKUP_OLLAMA` | `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | `http://host.docker.internal:11434/v1` |
| `SPEAKUP_PRIVATE` | | `~/SpeakUp-private` | |

스크립트는 검증에 쓴 조건을, Compose 기본값은 원래 값을 유지한다. 스크립트는 `LLM_PROVIDER=ollama`, `STT_PROVIDER=local`을 고정하고 외부 API 키를 비운다. 호스트와 Docker의 두 서비스에서 키가 0개인 것을 확인했다. `.env`에서는 DB 접속 값만 읽는다.

## 사전 검사

```bash
bash artifacts/phase6/run/speakup.sh doctor                 # 호스트 실행 기준
bash artifacts/phase6/run/speakup.sh doctor learn docker    # Docker 실행 기준
```

설치, 내려받기, 설정 변경을 하지 않는다. `start`도 먼저 같은 검사를 하고, 필요한 것이 빠졌으면 아무것도 켜지 않고 멈춘다.

| 검사 | 빠졌을 때 안내하는 것 |
|---|---|
| Docker, Compose | 켜거나 설치하는 방법 |
| Python 3.11 이상, 패키지, FFmpeg (호스트) | 설치 명령 |
| 웹 빌드, Node 22.12 이상 | 최신이면 Node가 없어도 된다 |
| Ollama 응답, 모델 두 종류 | `ollama pull` 명령과 용량 |
| Whisper 파일과 크기 | 내려받기 명령과 용량. 받다 끊긴 파일도 찾는다 |
| 저장 공간, Docker 메모리 | 권장값 |
| 포트 | 쓰고 있는 프로그램 이름과 번호 |
| PostgreSQL 접속 | `.env` 값 확인 안내 |
| `.env` | 로컬 실행과 맞지 않는 값 |

실패 상황별 출력은 [runner-failures.log](evidence/runner-failures.log)에 있다.

## 실행 중과 분석 가능의 구분

`GET /api/health/ready`는 audio 서비스가 직접 본 상태를 기능별로 알려 준다. 모델을 돌리지 않으며 로그인이 필요 없다. API 키와 DB 접속 값은 들어가지 않는다.

| 기능 | 필요한 것 |
|---|---|
| 계정과 기록 | PostgreSQL |
| 토익스피킹 | PostgreSQL, FFmpeg, 로컬 Whisper |
| 오픽 | 위 항목과 Ollama, 검토 모델 |
| 자유 연습 | PostgreSQL, FFmpeg, 집계 서비스, 코치와 코치 모델 |

`start`와 `status`는 이 결과를 “가능 / 불가와 이유”로 보여 준다. 기존 `GET /api/health/db`는 그대로다.

## 시작과 종료의 보장

- 순서: 검사 → 빌드(바뀌었을 때만) → DB → 코치 → 집계 → 음성 → 준비 확인 → 모델 예열
- 이미 켜져 있거나 다른 창에서 켜는 중이면 거절한다.
- 종료는 번호와 시작 시각이 모두 맞는 프로세스, 또는 이 스크립트의 컨테이너만 대상으로 한다.
- `stop`은 DB를 끄지 않고 볼륨을 지우지 않는다.
- Docker 이미지는 소스가 바뀐 때만 다시 만든다. Whisper 파일은 읽기 전용으로 연결하고 내려받지 않는다.
- 모든 포트는 `127.0.0.1`에서만 열린다.
- 예열한 Ollama 모델은 마지막 사용 뒤 최대 4시간 메모리에 남는다(약 3.6GB). 종료 뒤 바로 비우려면 `ollama stop qwen3:4b`.
