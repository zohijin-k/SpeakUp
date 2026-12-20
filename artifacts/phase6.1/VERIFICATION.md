# 검증 결과

2026-12-20, Apple M2 · 메모리 16GB · macOS. 재현 방법은 [REPRODUCTION](REPRODUCTION.md)에 있다.

실제 사람의 음성으로 확인한 것은 하나도 없다. 세 종류를 섞지 않고 적는다.

| 종류 | 뜻 |
|---|---|
| 실제 모델 | 합성 음성 파일을 실제 FFmpeg, Whisper, Ollama `qwen3:4b`, PostgreSQL로 처리 |
| 장애 주입 | 실제 서비스에 이름 붙인 장애 하나만 만듦 |
| 가상 장치 | 무음 브라우저와 가상 마이크·카메라로 실제 화면을 조작. 일부 회귀 검사는 모델 응답을 정해진 값으로 바꿔 쓴다 |

## 실제 모델

| 검사 | 수정 전 호스트 | 수정 전 Docker | 최종 호스트 | 최종 Docker |
|---|---|---|---|---|
| 가입, 로그아웃, 로그인 | 통과 | 통과 | 통과 | 통과 |
| 토익스피킹 음성 분석 | 통과 | 통과. t09 전사 1건이 기준과 다름 | 통과 | 통과. t09 전사 1건이 기준과 다름 |
| 오픽 확인 전사 검토 3건 | 통과 | **0/3** | 3/3 | 3/3 |
| 오픽 음성 분석 3건 | 통과 | **0/3** | 3/3 | 3/3 |
| 자유 연습 전사와 음성 측정 | 통과 | 통과 | 통과 | 통과 |
| 자유 연습 코칭과 질문 답변 | 통과 | **실패** | 통과 | 통과 |
| 기록 저장 | 통과 | 통과 | 통과 | 통과 |
| 합성 음성 50개의 전사 | | | 50개 모두 기준과 같음 | **6개 다름** |

기록: [수정 전 호스트](evidence/baseline-host.log), [수정 전 Docker](evidence/baseline-docker.log), [최종 호스트](evidence/final-host.log), [최종 Docker](evidence/final-docker.log), [전사 호스트](evidence/transcripts-host.log), [전사 Docker](evidence/transcripts-docker.log).

`final-docker.log`는 마지막 줄이 `1 failed`다. t09의 전사가 호스트 기준과 달라서이며, 기대값을 바꾸지 않고 실패로 남겼다. [원인](MODEL_RUNTIME.md#호스트와-docker의-전사-차이)

`docker compose up`을 설정 없이 실행한 경우는 [after-docker-default.log](evidence/after-docker-default.log)에 있다. 오픽은 동작하고, 코칭 두 항목은 `gemma3:4b`가 없어 실패한다.

## 장애 주입

| 검사 | 결과 |
|---|---|
| 호스트 API: 모델 7종, 음성 인식과 손상 파일, DB, 서비스 종료 | 63건 통과. [기록](evidence/faults-after.log) |
| 화면 복구: 토익, 오픽, 자유 연습, 저장 공간 | 모두 통과. [기록](evidence/recovery-after.log) |
| Docker: 모델 4종, 임시 공간 부족, 강제 종료 | 모두 통과. [기록](evidence/docker-faults.log) |
| 실행 스크립트: 잘못된 주소, 없는 모델, 포트 충돌, 이중 시작, 오래된 번호 | 모두 의도대로 동작. [기록](evidence/runner-failures.log) |

수정 전에 실패한 항목은 [faults-before.log](evidence/faults-before.log)와 [recovery-before.log](evidence/recovery-before.log)에 남겼다.

## 회귀

| 검사 | 결과 |
|---|---|
| Phase 5.2의 검사 21종 | 최종 코드에서 21/21 통과. [요약](evidence/regression.log), [상세](evidence/regression/) |
| Phase 6의 가상 장치 전체 흐름 | 통과. [기록](evidence/pipeline.log) |
| 웹 빌드와 타입 검사 | 통과. [기록](evidence/build.log) |
| 학습 프로필 시작과 종료 (호스트, Docker) | 통과. 계정을 만들지 않았고 DB의 구조와 행 개수가 그대로다. [기록](evidence/learn-profile.log) |

## 안정성

| 검사 | 종류 | 결과 |
|---|---|---|
| 400회 반복, 10.2분 | 실제 모델, API 요청 | 실패 0, 전사 변화 0 |
| 장시간 세션, 66.1분 | 실제 모델, 가상 마이크, 장애 주입 21회 | 오류 0, 중복 분석 0 |

자세한 측정은 [STABILITY_TEST](STABILITY_TEST.md)에 있다. 본 검사 전에 스크립트를 4분 돌려 본 것은 결과에 넣지 않았다.

## 개인정보

21종 안의 `modes`, `failures`, `boundaries`, `opic-privacy`, `opic-loop`가 최종 코드에서 확인한 내용이다. 모두 가상 장치다.

| 경로 | 아바타 모드에서 확인한 것 |
|---|---|
| MediaRecorder | 녹화 대상은 아바타 화면과 마이크뿐. 원본 카메라는 한 번도 녹화 대상이 아님 |
| IndexedDB | 저장된 미디어는 아바타 영상 1건 |
| LocalStorage, 서버에 저장된 리포트 | 이미지, 영상, 인코딩된 데이터 없음 |
| HTTP | 영상은 사용자가 MP4로 내려받을 때의 아바타 영상뿐. 나머지 파일은 음성 |
| WebSocket | 숫자와 참·거짓 값만 |
| 서버 임시 파일 | 서버가 받은 파일의 해시가 브라우저가 보낸 것과 모두 일치 |
| 권한 거부, 추적 실패, 렌더링 중단, 인코더 오류, 장치 분리, 로그아웃 | 원본 카메라 녹화 없음. 장치 사용이 끝남 |

- 음성 모드와 시험 연습은 카메라 권한을 요청하지 않았다.
- 다른 계정으로 로그인하면 이전 사용자의 기록과 녹음이 보이지 않았다.
- 실행 스크립트로 켠 서비스에 외부 API 키가 0개였고, 그 상태로 모든 분석이 동작했다.

이번에 바꾼 “사라진 시도 다시 열기”는 전사와 측정값만 다시 보낸다. 녹음이나 영상을 보내지 않는다.
