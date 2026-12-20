# Ollama 연결

## 누가 무엇을 호출하나

| 기능 | 서비스 | 모델 변수 (코드 기본값) | API |
|---|---|---|---|
| 오픽 의미 검토: 과제별 근거 문장 선택 | audio | `OLLAMA_REVIEW_MODEL` (`qwen3:4b`) | 네이티브 `/api/chat` |
| 자유 연습 리포트와 질문 답변 | coach | `OLLAMA_MODEL` (`gemma3:4b`) | 네이티브 `/api/chat` |
| 이전 방식의 OpenAI 호환 클라이언트 | coach | `OLLAMA_MODEL` | `/v1`. 지금 Ollama 경로의 화면 기능은 쓰지 않는다 |
| 준비 상태 확인 | audio, coach | | 네이티브 `/api/tags`. 생성하지 않음 |

토익스피킹 분석은 Ollama를 쓰지 않는다.

주소는 두 서비스가 `OLLAMA_BASE_URL` 하나를 함께 쓴다. 끝에 `/v1`이 있어도 없어도 된다. 네이티브 API를 부를 때는 `/v1`을 떼고 쓴다.

| 실행 방식 | 주소 |
|---|---|
| 호스트 | `http://127.0.0.1:11434/v1` |
| Docker | `http://host.docker.internal:11434/v1`. 기본값이라 따로 정하지 않아도 된다 |

`docker-compose.yml`은 Linux에서도 같은 이름이 통하도록 audio에 `host-gateway`를 추가했다. Linux 실행은 확인하지 않았다. Linux의 Ollama는 기본으로 `127.0.0.1`에서만 듣기 때문에 추가 설정이 필요할 수 있다.

## `qwen3:4b`와 `gemma3:4b`

- `qwen3:4b`는 Phase 4.1부터 오픽 검토와 코칭을 모두 검증한 모델이다. 이 컴퓨터에 설치돼 있다.
- `gemma3:4b`는 처음부터 있던 코치 기본값이다. 이 컴퓨터에 없고 품질을 검증한 기록이 없다.
- Compose와 `.env.example`의 기본값은 바꾸지 않았다. 실행 스크립트는 두 기능 모두 `qwen3:4b`를 명시해서 넘긴다.
- 다른 모델로 자동 전환하지 않는다. 바꾸려면 `SPEAKUP_COACH_MODEL`, `SPEAKUP_REVIEW_MODEL`로 지정한다.

## 수정 전후

같은 합성 답변과 같은 검사([probe.py](tests/probe.py))다. HTTP 200이 아니라 과제 판단과 인용이 답변 원문에 있는지를 본다.

| | 수정 전 Docker | 수정 후 Docker | 호스트 |
|---|---|---|---|
| 오픽 확인 전사 3건 | 모두 `failed`, 인용 0 | 모두 `complete`, 인용 2개씩 | 같음 |
| 오픽 음성 3건 | 모두 `failed` | `complete` 2, `partial` 1. Phase 5.1 결과와 같음 | 같음 |
| 자유 연습 리포트 | `failed` | `complete` | `complete` |
| 코치 질문 답변 | 502 | 답변 | 답변 |

기록: [수정 전](evidence/baseline-docker.log) · [수정 후, 설정 없이](evidence/after-docker-default.log) · [실행 스크립트 Docker](evidence/after-docker.log) · [호스트](evidence/after-host.log).
설정 없이 `docker compose up`만 하면 오픽은 동작하고, 코칭은 `gemma3:4b`를 설치해야 동작한다.

## 장애별 동작

실제 Ollama 앞에 중계기를 두고 장애를 만들었다. 학습자의 Ollama는 끄지 않았다. 호스트 7종, Docker 4종을 확인했다.

| 장애 | 오픽 | 자유 연습 | 서비스 로그 |
|---|---|---|---|
| 꺼짐, 잘못된 주소, 연결 끊김 | 전사와 측정은 저장, 과제 판단만 `failed` | 측정 리포트 저장, AI 부분만 실패 | `cannot reach Ollama` |
| 모델 없음 | 같음 | 같음 | `model … is not installed` |
| 응답 지연 | 25초 뒤 같음 | 65초 뒤 같음 | `no answer within 25s` |
| JSON이 아닌 출력, 없는 번호 선택 | 같음. 근거를 만들지 않음 | 같음 | `invalid model output` |
| 응답 도중 끊김 | 같음 | 같음 | `cannot reach Ollama` |

모두 복구 뒤 재시도로 완료됐고, 자유 연습의 측정값은 전후가 같았다. 토익스피킹은 영향을 받지 않았다.
