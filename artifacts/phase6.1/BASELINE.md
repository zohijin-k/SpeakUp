# 수정 전 상태

2026-12-20, `develop`의 `b322df4`에서 아무것도 고치지 않고 재현했다. `origin/develop`도 같은 커밋이다. 합성 음성과 임시 계정을 썼고, 학습자의 DB와 주소는 쓰지 않았다.

## 환경

| 항목 | 값 |
|---|---|
| 컴퓨터 | Apple M2, 메모리 16GB |
| Docker | 29.9.3, Compose 5.7.0, 가상 머신 8 CPU · 4.8GiB |
| Ollama | 0.11.10. 설치된 모델은 `qwen3:4b`(2.5GB)와 `bge-m3`. `gemma3:4b`는 없다 |
| 호스트 | Python 3.11.18, Node 26.13.1, FFmpeg 9.0, faster-whisper 1.2.1, CTranslate2 4.9.3 |
| Docker 이미지 | Python 3.11.18, FFmpeg 7.1.6, faster-whisper 1.2.1, CTranslate2 4.9.4 |

Whisper 파일은 Phase 4.1에서 고정한 것과 해시가 같다. 새로 내려받지 않았다.

| 모델 | 위치 | `model.bin` sha256 |
|---|---|---|
| base | Hugging Face 캐시, 리비전 `ebe41f70` | `d01c3014881c9c6f3133c182f3d2887eb6ca1c789a7538c5c007196857a0a6a9` |
| small | `.venv/q51/small`, 리비전 `536b0662` | `3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671` |
| medium | `.venv/q51/medium`, 리비전 `08e178d4` | `9b45e1009dcc4ab601eff815b61d80e60ce3fd8c74c1a14f4a282258286b51ae` |

## Phase 6에서 넘어온 문제의 재현 결과

| 문제 | 재현 | 기록 |
|---|---|---|
| Docker에서 오픽 과제 판단이 모두 `failed` | 재현. 확인 전사 검토 3/3, 음성 분석 5/5 | [baseline-docker.log](evidence/baseline-docker.log) |
| 오픽 의미 검토의 주소가 `127.0.0.1:11434`로 고정 | 확인. 컨테이너 안에서 연결 거부, `host.docker.internal:11434`는 200 | 같은 기록 |
| 코치 기본 모델 `gemma3:4b` 404 | 재현. 리포트의 AI 부분과 질문 답변이 모두 실패 | 같은 기록 |
| Docker는 medium, 검증은 base | 확인. 같은 base로 맞춰도 전사가 일부 다르다 | [MODEL_RUNTIME](MODEL_RUNTIME.md#호스트와-docker의-전사-차이) |
| 첫 실행의 모델 내려받기 | Phase 6에서 medium 1.5GB에 170.7초로 측정. 다시 내려받지 않았다 | [Phase 6 docker.log](../phase6/evidence/docker.log) |
| 장시간 브라우저 사용 미검증 | 이번에 검사했다 | [STABILITY_TEST](STABILITY_TEST.md) |

호스트 실행은 수정 전에도 같은 검사를 모두 통과했다([baseline-host.log](evidence/baseline-host.log)).
