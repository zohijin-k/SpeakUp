# SpeakUp Phase 3 검증 기록

2026-12-18 KST · 기준 커밋 `b612a4a` · `phase3/learning-workspace`

## 학습 흐름과 범위

홈 → 토익스피킹 또는 오픽 → 문항 선택 → 자유 연습 또는 한 문항 실전 연습 → 녹음 → 평가 → 피드백·내 답변·음성 측정 → 다시 연습 또는 다음 문항. 자유 연습에서는 답변 틀을 열 수 있고, 종료 후 직접 피드백을 요청한다. 실전은 시작 후 질문을 공개하고 종료 후에만 분석을 시작한다. 두 경로 모두 음성 전용이며 일반 연습의 Agent, 브라우저 음성 인식과 TTS를 불러오지 않는다.

|메뉴|반영한 기준|구현 범위|
|---|---|---|
|토익스피킹|[YBM 시험 구성](https://www.toeicswt.co.kr/common/template/viewContents.php?contentsCode=72) 11번 준비 45초, 답변 60초|재택근무와 협업에 관한 자체 의견 제시 문항. 실전에서 자동 시작·종료, 조기 종료 가능|
|오픽|[국내 OPIc 안내](https://www.opic.or.kr/senior/mail/2021/02/0208_1/OPIcIMPASS.pdf)와 [LTI의 한국 영어 OPIc 평가 자료](https://www.opic.or.kr/senior/event/2026/10/1027/Advancing_English_OPIc_Scoring_In_Korea_Final.pdf)|공원 묘사와 여행 경험에 관한 자체 주제 문항. 준비 카운트 없이 직접 종료. 앱 녹음 한도 10분은 자유 연습에도 적용된다.|

문항은 텍스트로 제공한다. 전체 모의고사, 적응형 출제, 공식 등급 및 정밀 발음 점수는 제공하지 않는다. [문항과 정책](../../services/audio-pipeline/app/english.py), [진행 상태와 녹음](../../apps/web/src/english.ts), [결과 표시](../../apps/web/src/english-review.ts)를 분리했다. 일반 연습은 기존 카메라·아바타·음성 모드를 유지한다. 아바타의 카메라 원본은 DOM, 녹화기, 저장소와 업로드에 들어가지 않는다. VRM 레지스트리와 두 모델은 그대로다.

## 무엇을 측정하고 해석하는가

- 로그인과 동일 출처 검사를 거친 영어 API는 로컬 faster-whisper만 허용한다. 영어를 지정하고 단어 시작·종료·확률을 받는다. 2초 이상 녹음에서 영어 단어 수를 전체 녹음 분으로 나눈다. 필러는 um, uh, erm, you know, I mean 등의 전사 후보이며 문맥상 정상 표현일 수 있다. 한국어 어절 기준이나 속도 판정은 적용하지 않는다.
- 단어 간격과 음향상 저음량을 구분한다. 각각 0.7초 이상이며 후자는 20ms 간격의 RMS가 −45 dBFS 미만인 구간이다. 유성음 F0의 10~90백분위 차이를 반음으로 표시한다. 저음량을 제외한 중앙 음량과 90백분위의 차이는 강세를 살펴보는 단서다. 녹음 환경과 자동 이득 조절의 영향을 받는다.
- 단어 타임라인과 원문 대조가 실패하거나 음량 근거가 없으면 언어 해석을 보류한다. 평균 단어 확률이 0.6 미만이어도 보류한다. 확률이 없거나 0.55 미만인 단어가 포함된 문장은 교정에서 제외한다. 확률은 모델의 출력이며 실제 정확도를 보증하지 않는다. 전사 오류, 필러 누락, 문장 경계 오류가 남을 수 있다.
- 주제 어휘, 질문별 구성 단서와 순서, 연결어, 반복 어휘를 찾는다. 제한된 문법·표현 규칙으로 원문 구간, 교정 이유와 교정문을 연결한다. 다시 말하기 문장은 검토된 원문에 축약과 간결화 규칙을 적용한다. 바꿀 부분이 없으면 원문을 유지한다. 빈칸 틀은 별도다. 이 방식으로 모든 문법 오류나 의미상 모순을 판정할 수는 없다.
- 로컬 Ollama `qwen3:4b`는 질문과 관련된 후보 문장의 번호만 선택한다. 번호와 구성 단서를 대조하고 모델의 자유 서술은 출력하지 않는다. 후보가 없거나 4,000자가 넘으면 AI 선택을 보류한다. 루프백 11434에서 모델을 사용할 수 없거나 잘못된 번호가 오면 측정과 규칙 결과를 유지한다. 서명된 계정·문항·전사로 AI만 다시 요청한다. 서버 재시작 등으로 서명이 만료되면 보관한 녹음에서 재분석할 수 있다.
- 녹음은 업로드 전에 계정별 IndexedDB에 저장한다. 서버에 임시로 만든 파일은 요청 종료 시 정리한다. 내 기록에서 대기 중인 답변을 다시 열 수 있다. 다른 기기와 자동 동기화하지 않으며 브라우저 데이터 삭제 시 사라진다. 일반 연습의 세션 API와 기존 프로젝트·리포트 저장 형식은 유지한다.

## Simbly를 참고한 화면 설계

[분석한 저장소 시점](https://github.com/zohijin-k/Simbly/tree/837973a8a02ad0784118f6ceb80f6be6ec3123d7)의 다섯 파일을 대조했다.

|자료|SpeakUp 적용|
|---|---|
|[디자인 시스템](https://github.com/zohijin-k/Simbly/blob/837973a8a02ad0784118f6ceb80f6be6ec3123d7/docs/service/DESIGN_SYSTEM_DEMO_1.md)|작업을 먼저, 세부 근거는 탭과 펼침 영역에 배치했다. 기존 SpeakUp의 S와 먹색 계열을 유지했다.|
|[개편 보고서](https://github.com/zohijin-k/Simbly/blob/837973a8a02ad0784118f6ceb80f6be6ec3123d7/docs/service/DESIGN_REFACTOR_REPORT.md)|기능 보존과 테마 검사를 분리하고 실제 뷰포트와 전체 페이지를 각각 캡처했다.|
|[layout.css](https://github.com/zohijin-k/Simbly/blob/837973a8a02ad0784118f6ceb80f6be6ec3123d7/web/css/layout.css)|정렬된 헤더와 가변 작업 열, 공통 간격을 적용했다. 높이는 100dvh와 minmax 트랙으로 배분했다.|
|[experience-layout.js](https://github.com/zohijin-k/Simbly/blob/837973a8a02ad0784118f6ceb80f6be6ec3123d7/web/views/experience-layout.js)|작업과 설정, 제어부를 분리했다. 모바일에서 세션과 Agent는 서랍으로 전환한다. 리포트의 목표 목록은 같은 DOM을 이동하며 재생·저장·재연습은 화면에 남는다.|
|[layout.spec.mjs](https://github.com/zohijin-k/Simbly/blob/837973a8a02ad0784118f6ceb80f6be6ec3123d7/tests/e2e/layout.spec.mjs)|라우트별 크기와 오류, 모달 닫기 검사를 여섯 해상도와 양쪽 테마로 확장했다.|

## 화면 비교

|화면|변경 전|변경 후|
|---|---|---|
|홈 1440 라이트|[뷰포트](before/index-1440-light.jpg) · [전체](before/index-1440-light-full.jpg)|[뷰포트](after/home-1440x900-light.jpg) · [전체](after/home-1440x900-light-full.jpg)|
|세션 준비 390 다크|[뷰포트](before/create-project-390-dark.jpg)|[뷰포트](after/setup-390x844-dark.jpg)|
|일반 연습 390 다크|[뷰포트](before/practice-390-dark.jpg)|[뷰포트](after/practice-390x844-dark.jpg) · [Agent](after/agent-390x844-dark.jpg)|
|기록 390 다크|[전체](before/dashboard-390-dark-full.jpg)|[뷰포트](after/history-390x844-dark.jpg)|
|리포트 390 다크|[뷰포트](before/report-390-dark.jpg) · [전체](before/report-390-dark-full.jpg)|[뷰포트](after/report-390x844-dark.jpg) · [전체](after/report-390x844-dark-full.jpg)|
|영어 문항과 결과|신규|[문항](after/lesson-390x844-light.jpg) · [모바일 결과](after/answer-coach-390x844-light.jpg) · [실제 분석](after/english-coach.jpg)|

변경 전은 1440×900 라이트, 1280×720 라이트, 390×844 다크에서 캡처했다. [기준 측정](evidence/before.log)에서 390 화면의 세션 준비 폭은 447px, 기록과 리포트 높이는 각각 1631px, 2492px였다. 변경 전 리포트는 빈 상태이며 변경 후에는 긴 데이터가 있는 합성 세션을 넣었다.

## 기능 검증

|검사|결과와 증거|
|---|---|
|화면|[최종 300건](evidence/layout-final.log)과 [가상 미디어·로그인 48건](evidence/media-layout.log) 통과. 1920×1080, 1440×900, 1280×800, 1280×720, 768×1024, 390×844 각각 라이트와 다크로 실행했다.|
|화면 판정 범위|[레이아웃 검사](tests/layout.mjs)는 문서 크기와 스크롤 위치, 지정한 조작 버튼의 경계와 중심점 가림, 가로 넘침과 hidden·clip 잘림, 형제 요소의 겹침을 검사한다. 입력·긴 전사·모달 상태와 탭 유지, 녹음 타이머·일시정지를 확인했다. [별도 검사](tests/media-layout.mjs)는 로그인과 실제 가상 장치 녹화·오류 복구 화면을 크기별로 전환한다. Chrome 자동 검사와 표본 시각 검수 범위이며 모든 글리프나 OS·브라우저 조합의 보증은 아니다.|
|극단 데이터|일반 기록 61건, 영어 기록 81건, 50개 전사 구간, 장문 영어 전사, 띄어쓰기 없는 Agent 답변, 긴 오류와 모달 피드백을 주입했다. 브라우저가 실제로 인식한 문장과 레이아웃용 반복 문장을 구분했다.|
|영어|[가상 마이크 → 실제 Whisper base → 로컬 모델](evidence/english.log), [오류·결측·무음·교정·AI 근거](evidence/engine.log), [모델 장애와 서명 재시도](evidence/retry.log). 첫 업로드의 502 응답은 의도적으로 주입했다. 실전 준비와 녹음 시간은 실제 경과 시간을 사용했다. 같은 실행의 마지막 오픽 단계에서 시간 초과가 발생했다. 문항 수신 전 입력 가능성을 찾아 시작 옵션을 준비 완료 뒤 표시하도록 수정했다. [지연 응답·로그인·복구 검사](evidence/auth-retry.log)와 [오픽 별도 재실행](evidence/opic.log)에서 수동 종료와 평가를 확인했다.|
|일반 세 모드|[녹화·저장·재생](evidence/modes.log), [미디어 디코딩과 해시·DB 대조](evidence/media.log), [모드 경계](evidence/boundaries.log), [장치·모델·인코더 장애](evidence/failures.log), [빌드 결과](evidence/static.log). 실제 사람의 추적 정밀도는 측정하지 않았다.|
|기존 분석·격리|[근거](evidence/grounding_test.log), [오답 거부](evidence/reject.log), [신뢰도](evidence/reliability.log), [소유권](evidence/contract.log), [장애 주입](evidence/faults.log), [브라우저 복구](evidence/recovery.log), [평가 보류](evidence/withheld.log), [과거 녹화 탐색](evidence/seek.log), [탭 격리](evidence/browser-cases.log), [음성 질문](evidence/voice.log), [언어](evidence/language.log).|
|전체 여정|[첫 실행](evidence/print-journey.log)에서 2~5번 통과. 1번은 실시간 전사에서 비어 있지 않은 응답이 기록되지 않았다. [같은 1번 재실행](evidence/journey-retry.log)에서 전사·웹소켓 재접속·저장·인쇄·계정 격리 통과. 발생 원인은 확정하지 못했다.|
|한국어 후속 예문|[초기 실행](evidence/semantic.log)에서 빠름 후속 질문은 두 차례의 모델 검증 거부로 502가 발생했다. [수정 중 실행](evidence/semantic-final.log)은 형식 검사에 통과했으나 개요만 출력했다. 검증기에 개요 거부를 추가하고 예문 요청을 바꿨다. [최종 검증](evidence/followup.log)은 직접 읽을 수 있는 문장과 개요 거부를 확인했다. [브라우저 재실행](evidence/semantic-verified.log)에서도 실제 모델 답변과 화면, 무음 TTS 인자가 일치했다.|

[프로덕션 빌드](evidence/build.log)와 [정적 서비스 탐색](evidence/production.log)도 통과했다. 기존 3D 모듈은 번들 크기 경고가 남는다.

## 재현

[Phase 2 환경 안내](../phase2/REPRODUCTION.md)의 합성 입력과 로컬 모델 캐시를 사용한다. 테스트용 합성 파일과 모델, 임시 DB는 커밋에 포함하지 않는다. 테스트용 서버는 일회용 PostgreSQL과 루프백 서비스만 사용한다. 모든 브라우저 테스트는 기존 silent.mjs의 가상 미디어·음소거·TTS 대체를 거친다.

저장소 루트의 첫 터미널에서 실행한다.

```sh
(cd apps/web && npm run build)
bash artifacts/phase2/tests/pattern.sh
bash artifacts/phase2/tests/stack.sh
```

두 번째 터미널에서 실행한다. say는 -o를 지정해 파일로만 합성한다. 서버와 모델 처리 시간을 고려해 긴 테스트는 순서대로 실행한다. 로그와 캡처는 재실행 시 갱신된다.

```sh
export PATH="$PWD/.venv/bin:$PATH" PYTHONPATH="$PWD" HF_HUB_OFFLINE=1 NUMBA_CACHE_DIR="$PWD/.venv/numba"
export PLAYWRIGHT_MODULE="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs"
export LLM_PROVIDER=ollama OLLAMA_MODEL=qwen3:4b OLLAMA_BASE_URL=http://127.0.0.1:11434/v1
d=artifacts/phase3
say -v Samantha -o .venv/phase3-test.aiff 'I think companies should let people work from home because it saves time. For example, I do not have to drive to the office.'
ffmpeg -v error -y -i .venv/phase3-test.aiff -ar 48000 .venv/phase3.wav
bash "$d/tests/regress.sh" modes failures boundaries static
sed 's|root = Path("artifacts/phase2")|root = Path("artifacts/phase3")|' artifacts/phase2/tests/inspect_media.py > "$d/.run/inspect_media.py"
QA_DB_PASSWORD="$(cat .venv/phase2-key)" python "$d/.run/inspect_media.py"
bash "$d/tests/regress.sh" checks reject grounding_test contract reliability faults
bash "$d/tests/regress.sh" semantic voice browser-cases language seek recovery withheld journey
python "$d/tests/engine.py"
python "$d/tests/retry.py"
python "$d/tests/followup.py"
node "$d/tests/english.mjs"
node "$d/tests/build.mjs"
node "$d/tests/auth-retry.mjs"
node "$d/tests/layout.mjs"
node "$d/tests/media-layout.mjs"
```

초기 화면 캡처는 기준 커밋의 서버를 실행한 상태에서 tests/before.mjs를 사용했다. 검증을 마치면 첫 터미널에서 Ctrl+C로 임시 DB와 서버를 종료한다.
