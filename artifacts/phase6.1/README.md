# Phase 6.1 · 실사용 검증 전 안정화

Phase 6 준비에서 드러난 실행 환경, 모델 연결, 복구 문제를 고쳤다. 기능, 화면 디자인, 문제은행, 평가 정책, 기본 모델은 바꾸지 않았다.

## 판정

| 구분 | 판정 |
|---|---|
| A. 기술 안정성 | **호스트 실행: Go.** Docker 실행: Conditional Go. 분석은 모두 동작하지만 전사가 호스트와 일부 다르다. 실제 마이크와 카메라는 학습자가 처음 쓸 때 확인한다 |
| B. 학습 효과 | **사용자 검증 대기.** 실제 학습자의 음성으로 얻은 결과는 없다 |

## 학습 시작

```bash
bash artifacts/phase6/run/speakup.sh start
```

네 기능이 모두 `[가능]`이면 Chrome에서 **http://127.0.0.1:8000/** 을 연다. 끄기는 `stop`, 상태는 `status`, 점검은 `doctor`다. 자세한 안내는 [USER_START_GUIDE](USER_START_GUIDE.md)에 있다.

## 고친 것

| 결함 | 수정 전 | 수정 후 |
|---|---|---|
| Docker에서 오픽 과제 판단 | 확인 전사 0/3, 음성 0/3 | 3/3, 3/3. 근거 문장 포함 |
| Docker의 자유 연습 코칭 | 404로 실패 | 실행 스크립트에서 완료 |
| 서버는 켜졌는데 분석이 안 되는 상태 | 구분할 방법 없음 | 켜기 전 검사와 기능별 가능 여부 |
| 자유 연습 분석 중 서비스 재시작 | “다시 시도”가 계속 실패 | 같은 전사와 측정값으로 완료 |
| DB가 멈춘 경우 | 30초 넘게 응답 없음 | 5초 뒤 원인 안내 |
| DB가 꺼진 동안 새로 고침 | 로그아웃된 것처럼 로그인 화면 | 원인 안내, 복구되면 로그인 없이 복귀 |
| 강제 종료 뒤 임시 녹음 | 시스템 임시 폴더에 남음 | 전용 폴더에 두고 시작·종료 때 비움 |
| 종료 명령 | 번호가 재사용되면 다른 프로그램을 끌 수 있음 | 시작 시각까지 확인 |
| Compose의 8000 포트 | 모든 네트워크에 열림 | 이 컴퓨터에서만 열림 |

원인과 근거는 [ROOT_CAUSE_ANALYSIS](ROOT_CAUSE_ANALYSIS.md)에 있다.

## 나아지지 않았거나 나빠진 것

- **Docker의 전사가 호스트와 다르다.** 합성 음성 50개 중 6개다. 원인은 찾았지만 고치지 않았다. 그래서 `final-docker.log`에 실패 1건이 남아 있다.
- **`docker compose up`을 직접 쓰면 코칭은 여전히 실패한다.** 기본값 `gemma3:4b`가 설치돼 있지 않다. 새 모델 내려받기와 기본값 변경은 승인이 필요해 안내만 추가했다.
- **시작이 조금 느려질 수 있다.** 켤 때 Ollama 모델을 미리 올린다. 대신 첫 오픽 분석이 제한 시간을 넘기지 않는다.
- **Ollama 모델이 더 오래 메모리에 남는다.** 마지막 사용 뒤 5분이 아니라 최대 4시간, 약 3.6GB다.
- 나머지 한계는 [ISSUES_AND_RISKS](ISSUES_AND_RISKS.md)에 있다.

## 검증 요약

| 검사 | 결과 |
|---|---|
| 전체 흐름, 호스트 | 모두 통과 |
| 전체 흐름, Docker | t09 전사 차이 1건을 빼고 통과 |
| 장애 주입, 호스트 API | 63건 통과 |
| 화면 복구, Docker 장애 | 모두 통과 |
| Phase 5.2 회귀 21종 | 21/21 |
| 400회 반복 | 실패 0 |
| 장시간 세션 | 실제 66.1분. 분석 365건, 오류 0, 중복 0 |

## 문서

| 문서 | 내용 |
|---|---|
| [USER_START_GUIDE](USER_START_GUIDE.md) | 학습자용 시작, 종료, 문제 해결 |
| [ENVIRONMENT_CONFIGURATION](ENVIRONMENT_CONFIGURATION.md) | 호스트와 Docker, 설정, 사전 검사 |
| [OLLAMA_INTEGRATION](OLLAMA_INTEGRATION.md) | 주소, 모델의 역할, 장애별 동작 |
| [MODEL_RUNTIME](MODEL_RUNTIME.md) | Whisper 선택, 속도와 메모리, 전사 차이 |
| [BASELINE](BASELINE.md) · [ROOT_CAUSE_ANALYSIS](ROOT_CAUSE_ANALYSIS.md) | 수정 전 상태, 결함의 원인 |
| [RECOVERY_VERIFICATION](RECOVERY_VERIFICATION.md) | 실패와 복구 |
| [STABILITY_TEST](STABILITY_TEST.md) | 400회 반복과 장시간 세션 |
| [VERIFICATION](VERIFICATION.md) | 검사 종류별 결과, 개인정보 |
| [ISSUES_AND_RISKS](ISSUES_AND_RISKS.md) | 남은 문제, 확인하지 못한 것, 다음 후보 |
| [REPRODUCTION](REPRODUCTION.md) · [evidence](evidence/README.md) | 재현 명령, 기록 |

Phase 6의 문서와 기록은 그대로다. `artifacts/phase6/run/speakup.sh`만 같은 명령을 유지한 채 이 폴더의 새 스크립트를 부르도록 바꿨고, 원본은 [보존본](evidence/speakup-phase6-original.sh)으로 남겼다. Phase 6 문서에 적힌 Docker 오픽 실패와 주소 고정 문제는 이 단계에서 해결됐다.
