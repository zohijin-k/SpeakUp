# 기록 목록

모두 합성 음성과 임시 계정으로 얻었다. 실제 사용자의 녹음, 전사, 계정은 없다. 파일 안의 문장은 Phase 5.1의 합성 답변이다.

| 파일 | 내용 | 종류 |
|---|---|---|
| `baseline-host.log`, `baseline-docker.log` | 수정 전 전체 흐름 | 실제 모델 |
| `after-docker-default.log` | 수정 후, 설정 없이 `docker compose up` | 실제 모델 |
| `after-host.log`, `after-docker.log` | 수정 후 전체 흐름과 재시작 뒤 복원 | 실제 모델 |
| `final-host.log`, `final-docker.log` | 최종 코드의 전체 흐름 | 실제 모델 |
| `transcripts-host.log`, `transcripts-docker.log` | 합성 음성 50개의 전사 비교 | 실제 모델 |
| `host-docker-stt-cause.log` | 전사 차이의 원인 | 실제 모델 |
| `bench.jsonl` | 모델 세 종류의 시간과 메모리 | 실제 모델 |
| `numba-cache.log` | Docker 첫 분석과 컴파일 캐시 | 실제 모델 |
| `soak.log`, `soak-memory.log` | 400회 반복, 10분 | 실제 모델 |
| `session.log` | 화면에서 이어 쓴 장시간 세션 | 실제 모델, 가상 마이크, 장애 주입 포함 |
| `faults-before.log`, `faults-after.log`, `docker-faults.log` | API 장애 | 장애 주입 |
| `recovery-before.log`, `recovery-after.log` | 화면에서의 복구 | 장애 주입, 가상 마이크 |
| `runner-failures.log` | 실행 스크립트의 실패 상황 | 장애 주입 |
| `learn-profile.log` | 학습 프로필 시작과 종료 | 분석 요청 없음 |
| `pipeline.log` | Phase 6 전체 흐름 재실행 | 실제 모델, 가상 마이크 |
| `regression.log`, `regression/` | Phase 5.2의 검사 21종 | 가상 장치, 일부 고정 응답 |
| `build.log` | 웹 빌드 | |
| `speakup-phase6-original.sh` | 바꾸기 전 Phase 6 실행 스크립트 | 보존본 |
