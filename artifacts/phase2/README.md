# SpeakUp Phase 2 검증 보고서

2026-12-18 · 기준 `027e4be` · 로컬 브랜치 `phase2/practice-modes`

세 모드가 가상 장치로 전체 연습 과정을 통과했다. 아바타의 기본 모델은 직접 제작한 주황색 고양이다. 실기기 검증과 자유 형식 실시간 코칭 품질 검토는 남아 있다. Phase 3는 시작하지 않았다.

[구조와 기술적 결정](ARCHITECTURE.md) · [개인정보 및 미디어 경로](PRIVACY.md) · [무음 재현 절차](REPRODUCTION.md) · [모드 선택 화면](screens/selection.png)

## 모드별 결과

[전체 여정 로그](evidence/modes.log)와 [정적 빌드 확인](evidence/static-browser.log)을 참조한다. 모드 선택 전에 권한 요청이 없었다. 각 모드에서 선택 → 권한 요청 → 초기화 → 기록 → 일시정지·재개 → 종료·트랙 해제 → 분석 → 리포트 저장 → 새로고침 → 복기 → 파일 다운로드를 확인했다. 기록 중 모드 변경 시도는 무시됐다. 로그아웃 후 다른 계정은 이전 계정의 로컬 미디어를 읽을 수 없었고 서버는 세션 조회에 403을 반환했다.

| 모드 | 선택 후 입력과 기록 | 이번 입력에서 평가한 항목 | 캡처 |
|---|---|---|---|
| 카메라 | 카메라와 마이크, 원본 WebM·MP4. VRM 로드와 동시 아바타 녹화 0건 | 시선·표정·전달력 | [녹화](screens/camera-record.png) · [리포트](screens/camera-report.png) · [복기](screens/camera-replay.png) |
| 아바타 | 카메라 추적과 마이크, 고양이 WebM·MP4. 분석에는 음성만 전송 | 시선·표정·전달력 | [녹화](screens/avatar-record.png) · [리포트](screens/avatar-report.png) · [복기](screens/avatar-replay.png) |
| 음성 | 마이크와 파형, 오디오 WebM. 카메라 요청과 MediaPipe·VRM 로드 0건 | 전달력. 전사 3구간과 종합 점수 50.1 확인 | [녹음](screens/voice-record.png) · [리포트](screens/voice-report.png) · [복기](screens/voice-replay.png) |

이번 합성 입력에서는 영상 모드에서도 자세·제스처를 평가할 근거가 부족했다. 미측정 항목은 null과 사유를 보존하며 평균에서 제외했다. [별도 음성 입력 시험](evidence/checks.log)에서도 한국어 49.3점, 영어 74.4점의 전달력 평가를 확인했다. 점수는 해당 합성 입력에서 나온 값이며 모드 간 우열을 나타내지 않는다.

검증에는 Chrome 159, SwiftShader, 로컬 MediaPipe·VRM, Whisper base CPU int8, Ollama qwen3:4b와 일회용 PostgreSQL 16을 사용했다. 가상 카메라와 합성 음성 파일을 사용하고 브라우저를 음소거했다. TTS는 인자를 가로채 확인했다. 실제 장치 사용과 유료 API 호출은 0건이다. 검증 종료 후 시험 서비스와 일회용 DB를 종료했다.

## 장애와 데이터 경계

- [장애 시험 16개 확인](evidence/failures.log)에서 카메라·마이크 [권한 거부](screens/error-denyCamera.png), [VRM 실패](screens/error-vrm.png) 후 재시도, [MediaPipe 로드 실패](screens/error-model.png), [얼굴 추적 상실](screens/error-lost.png) 후 명시적 음성 선택을 다뤘다.
- [렌더링 중단](screens/error-render.png), [인코더 예외](screens/error-encoder.png), [비동기 녹화 오류](screens/error-async.png), 세 모드의 [장치 연결 해제](screens/error-disconnect.png), 음성 페이지 이탈, 아바타 로그아웃 시 트랙 종료를 확인했다. 아바타 오류에서 카메라 영상으로 자동 전환하지 않았다.
- [경계 시험](evidence/boundaries.log)에서 같은 시도의 서버 모드 변경 거부, 일시정지 상태 종료, 임시 음성 저장 용량 오류 후 재시도, 잘못 연결된 음성 차단, 분석 503 및 재개 410 후 음성만 재전송을 확인했다. 모드나 측정 축이 다르면 종합 점수를 직접 비교하지 않았다.

## Phase 1.1 회귀

| 항목 | 결과와 증거 |
|---|---|
| 가입부터 내보내기까지 | [카메라 전체 여정 5/5](evidence/print-journey.log). Vite와 정적 빌드에서 재로그인·새 세션·코칭·녹화·분석·로컬 및 DB 저장·복기·성장 기록·MP4·PDF를 확인했다. 첫 회에는 소켓 재연결과 분석 중 새로고침도 포함했다. |
| 평가 근거 | [추천 10/10 재검산](evidence/audit.log). 느린 속도 5건, 쉼 4건, 필러 1건. [근거 부족 처리](evidence/grounding_test.log)와 [잘못된 응답 거부](evidence/reject.log)도 통과했다. |
| 인증과 세션 | [API 계약](evidence/contract.log)에서 기존 계정 암호 해시 전환, 리포트 유지, 동시 세션과 HUD 분리, 토큰 폐기를 확인했다. [브라우저 시험](evidence/browser-cases.log)에서 다른 탭 로그아웃과 프로젝트 격리를 확인했다. |
| Agent 의미 정확성 | [직접 질문 6개 응답](evidence/semantic.log)에서 근거 부족과 빠름·느림·보통, 후속 질문의 의미 및 화면·TTS 인자 일치를 검증했다. [음성 대체 경로](evidence/voice.log), [속도 판정](evidence/reliability.log), [언어 전달](evidence/language.log)도 확인했다. |
| 복구와 호환성 | [기존 이중 녹화 복기](evidence/seek.log)에서 원본·아바타 탐색과 과거 시도 집계를 확인했다. [AI 재시도](evidence/recovery.log)는 업로드 한 번으로 전사·수치를 보존했다. [짧은 발화](evidence/withheld.log)는 새로고침 후에도 평가 보류였다. [장애 주입](evidence/faults.log)에서 전사·운율·AI 오류 복구를 확인했다. |
| 정적 검사 | [타입 검사 및 빌드](evidence/build.log), [Python·JS 검사와 입력 해시, MP4 디코딩 및 PDF 확인](evidence/static.log)을 통과했다. |

## 잔여 문제와 Phase 3 진입 조건

1. 실시간 자동 코칭에서 필러 사용을 잘못 칭찬한 사례가 전체 여정 5회차에 있었다. Whisper 오인식도 있었다. 자동 코칭과 직접 질문, 종합 리포트는 각각 품질을 확인해야 한다. 진입 전에 해당 발화의 기대 응답을 정하고 재검증한다.
2. 별도 동의를 받은 뒤에만 실기기로 권한 허용·거부, 사용 중 분리, 종료 표시등, 내장·외장 마이크, 음성 인식과 TTS, 일시정지 후 입 모양과 소리 동기화를 확인한다. GPU·브라우저·모바일 조합별로 추적 상실과 복구, 전체 화면과 복기·MP4 노출 검사를 반복한다.
3. 장시간 연습, 실제 디스크 부족, 탭 중단 및 서버 재시작 시 복구 범위를 검증한다. 현재 단일 워커의 세션 상태와 분석 재시도 캐시는 재시작에 취약하다. 임시 분석 음성이 남을 수 있는 실패 시점과 보관 기간도 배포 전에 검토한다.
4. Three.js 번들 크기 경고와 장애 주입 프로세스 종료 시 Python 세마포어 정리 경고가 있었다. 장시간 반복 실행에서 자원 증가 여부를 확인한다. 개인정보 검증 범위와 한계는 [별도 보고서](PRIVACY.md)에 정리했다. 이 항목들을 확인하고 추가 작업 범위를 승인받은 뒤 다음 단계 진입을 판단한다.
