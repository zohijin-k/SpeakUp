# 독립 검증과 동일한 36항목

기존 독립 검증표와 Phase 1 비교표에서 항목명·순서·이전 판정을 대조했다. PASS는 오른쪽에 적은 시험 조건에서만 유효하다. 실장치 시험은 제외했다. 로그 파일명은 해당 시험 코드와 연결된다.

|번호|기능|독립 검증|Phase 1|1.1|검증 범위와 근거|
|---:|---|---|---|---|---|
|1|웹 빌드, 서비스 기동|PASS|PASS|PASS|정적 빌드와 네 서버 기동. Compose는 구성 검사까지 [build](evidence/build.log) [static](evidence/static.log)|
|2|회원가입·로그인|PASS|PASS|PASS|신규 가입과 재로그인, 구형 해시 이전 [print-journey](evidence/print-journey.log) [contract](evidence/contract.log)|
|3|인증 지속·소유권|FAIL|PASS|PASS|익명 및 소유권 검사, 로그아웃 쿠키 재사용 차단 [contract](evidence/contract.log) [browser-cases](evidence/browser-cases.log)|
|4|새 세션·포커스|PASS|PASS|PASS|새 프로젝트에서 연습과 포커스 설정 [print-journey](evidence/print-journey.log)|
|5|기존 세션·대화 이어하기|PARTIAL|PARTIAL|PARTIAL|기존 대화 복원. 장기 이력의 전 경로 미확인 [recovery](evidence/recovery.log)|
|6|프로젝트 관리|PARTIAL|PARTIAL|PARTIAL|계정 간 분리. 모든 편집 및 삭제 동선 미확인 [browser-cases](evidence/browser-cases.log)|
|7|다중 사용자·WS 분리|FAIL|PASS|PASS|동시 HUD 구분, 타인 종료 금지, 로그아웃 시 소켓 종료 [contract](evidence/contract.log)|
|8|루브릭 선택|PARTIAL|PARTIAL|PARTIAL|6개 설정 로딩. 시나리오별 코칭 품질은 별도 [checks](evidence/checks.log)|
|9|가상 권한 허용·거부|PASS|PASS|PASS|가상 장치 허용과 모의 거부 [browser-cases](evidence/browser-cases.log) [print-journey](evidence/print-journey.log)|
|10|실제 카메라·마이크, 브라우저 권한 철회|NOT VERIFIED|NOT VERIFIED|NOT VERIFIED|사용자 보호를 위해 실장치를 활성화하지 않음|
|11|시작·일시정지·재개·종료|PASS|PASS|PASS|두 MediaRecorder의 일시정지, 타이머, 재개와 종료 [print-journey](evidence/print-journey.log)|
|12|브라우저 미디어 보존·이중 녹화|PASS|PASS|PASS|두 미디어 키와 복기, 실패 후 원본 보존 [print-journey](evidence/print-journey.log) [recovery](evidence/recovery.log)|
|13|자동 장치 해제·단절 복구|FAIL|PARTIAL|PARTIAL|초기화 실패 시 트랙 종료, WS 재연결. 물리 분리 미확인 [recovery](evidence/recovery.log) [print-journey](evidence/print-journey.log)|
|14|시선·표정·자세·제스처|PARTIAL|PARTIAL|PARTIAL|합성 추적 프레임과 미추적 대조. 실제 동작 정확도 미확인 [reliability](evidence/reliability.log) [contract](evidence/contract.log)|
|15|한국어 배치 STT|PARTIAL|PARTIAL|PARTIAL|한국어 음성 인식 성공. 일부 어휘 오인식 확인 [semantic](evidence/semantic.log) [reliability](evidence/reliability.log)|
|16|구간 운율·침묵·필러·속도|PASS|PASS|PASS|긴 공백, 필러 후보, 속도 구간별 분류 [checks](evidence/checks.log) [reliability](evidence/reliability.log)|
|17|영어·음성 전용|PARTIAL|PARTIAL|PARTIAL|en·ko 전달과 음성 전용 축 확인. 영어 인식 정확도 미평가 [language](evidence/language.log) [contract](evidence/contract.log) [checks](evidence/checks.log)|
|18|녹화 파일 직접 업로드 UI|NOT IMPLEMENTED|NOT IMPLEMENTED|NOT IMPLEMENTED|저장소에서 직접 진입해 처리만 확인. 별도 업로드 UI 없음 [withheld](evidence/withheld.log)|
|19|WS→규칙→HUD|PASS|PASS|PASS|서로 다른 두 WPM과 각 HUD의 경고 확인 [contract](evidence/contract.log)|
|20|연습 화면의 실시간 WPM·필러·침묵|PARTIAL|PARTIAL|PARTIAL|최근 구간 속도 검산. 연속 실시간 필러·공백 정확도 미평가 [semantic](evidence/semantic.log)|
|21|7종 트리거|PASS|PASS|PASS|일곱 종류 트리거의 경계 조건 [browser-cases](evidence/browser-cases.log)|
|22|LLM 피드백|PARTIAL|PARTIAL|PARTIAL|자동 발화는 모델 부하 시 생략될 수 있으며 정확성 전수 검증 없음 [print-journey](evidence/print-journey.log)|
|23|직접 질문|PARTIAL|PASS|PASS|실모델의 응답과 거부해야 할 모의 출력 구분 [semantic](evidence/semantic.log) [reject](evidence/reject.log)|
|24|로컬 음성 질문|FAIL|PASS|PASS|가상 마이크에서 Web Speech 없이 실제 전사와 로컬 Agent 확인 [voice](evidence/voice.log)|
|25|브라우저 실제 Web Speech 인식|NOT VERIFIED|NOT VERIFIED|NOT VERIFIED|실제 브라우저 음성 인식 서비스 비활성화|
|26|전사 이벤트 이후 처리|PASS|PASS|PASS|이벤트 주입 및 별도 실제 로컬 인식 경로 [browser-cases](evidence/browser-cases.log) [voice](evidence/voice.log)|
|27|음성 답변 TTS|PARTIAL|PARTIAL|PARTIAL|발화 인자와 화면 일치. 소리 재생 없음 [semantic](evidence/semantic.log)|
|28|종합 리포트 생성|FAIL|PARTIAL|PASS|정량 지표를 보존하며 근거가 있는 항목만 선택·저장. 근거 부족 시 해석 보류 [print-journey](evidence/print-journey.log) [reliability](evidence/reliability.log) [grounding](evidence/grounding.log)|
|29|분석 장애 후 재시도|FAIL|PASS|PASS|AI 실패와 저장 실패 복구. 영상 업로드 한 번 [recovery](evidence/recovery.log)|
|30|STT·LLM 장애 처리|PARTIAL|PASS|PASS|STT·운율 단계 오류, 닫힌 모델 포트와 잘못된 출력 복구 [faults](evidence/faults.log)|
|31|원본·아바타 복기와 시점 이동|PASS|PASS|PASS|원본과 기존 아바타 영상의 재생과 시점 이동 [seek](evidence/seek.log) [print-journey](evidence/print-journey.log)|
|32|자동 전사 자막·재생 위치 양방향 동기화|NOT IMPLEMENTED|NOT IMPLEMENTED|NOT IMPLEMENTED|기존 미구현 범위 유지|
|33|PDF|PARTIAL|PARTIAL|PARTIAL|인쇄 이벤트와 Chrome PDF 텍스트 확인. OS 저장 대화상자 미확인 [print-journey](evidence/print-journey.log) [files](evidence/files.log)|
|34|MP4|PARTIAL|PASS|PASS|Vite와 정적 서버에서 다운로드, 표본 디코딩 [print-journey](evidence/print-journey.log) [files](evidence/files.log)|
|35|성장 저장·새로고침|PARTIAL|PARTIAL|PARTIAL|동일 시도 중복 방지, 서로 다른 시도 평균 및 재진입. 장기간 추이 미평가 [seek](evidence/seek.log) [print-journey](evidence/print-journey.log)|
|36|실연습→완료 DB 저장→리포트 화면|NOT VERIFIED|PASS|PASS|가상 장치 녹화, 실제 로컬 전사와 모델, DB와 화면의 근거 일치 [print-journey](evidence/print-journey.log)|
