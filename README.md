# SpeakUp

**AI 면접, 자유 말하기, 발표를 내 컴퓨터에서 연습하는 말하기 코치입니다.** 지원 직무에 맞는 질문에 답하고, 녹음을 들으며 직접 한 일과 그 결과를 얼마나 구체적으로 설명했는지 확인하세요. 토익스피킹과 오픽도 같은 학습 기록에서 복습할 수 있습니다.

[AI 면접](#ai-면접) · [연습과 복습](#연습과-복습) · [계정과 학습 목표](#계정과-학습-목표) · [주요 기능](#주요-기능) · [로컬 실행](#로컬-실행) · [검증 결과](#검증-결과) · [데이터와 현재 한계](#데이터와-현재-한계)

![AI 면접을 기본으로 선택한 SpeakUp 홈과 다섯 가지 연습 분야](docs/screenshots/home.png)

SpeakUp은 2026 전북대학교 SW경진대회 동상 수상작으로 시작한 팀 프로젝트입니다. [경진대회 제출 버전](https://github.com/zohijin-k/SpeakUp/tree/contest)의 발표·면접 코칭에 영어 시험 연습과 답변 복습 기능을 더했습니다. 기본 구성은 로컬에서 Whisper와 Ollama를 실행하며 유료 API 키가 필요 없습니다.

## AI 면접

**홈에서 ‘AI 면접 시작’을 누르고 직무만 입력해도 공통 질문으로 시작할 수 있습니다.** 이력서나 채용 공고가 있다면 다음과 같이 활용해 보세요.

| 준비한 자료 | 질문을 만드는 방식 |
| --- | --- |
| 이력서 또는 포트폴리오 | 지원 직무와 관련된 프로젝트부터 질문합니다. PDF에서 가져온 문장을 확인하고 다듬을 수 있습니다. 오래 걸리면 다른 파일로 교체하거나 **읽기 취소하고 직접 입력**을 선택하세요. |
| 채용 공고 | ‘SQL 필수’, ‘백엔드 개발’처럼 짧은 요건도 인용합니다. 관련 경험이 있다면 무엇을 했는지, 처음이라면 무엇을 준비했는지 답할 수 있습니다. |
| 이력서와 공고 | 공고의 요구사항을 프로젝트 순위에 반영하고, 질문 아래에 근거 문장과 관련 키워드를 표시합니다. |

### 같은 이력서로 직무를 바꾸면

아래 두 화면에서 바꾼 것은 지원 직무입니다. 같은 [예시 이력서](docs/screenshots/interview-setup.png)를 넣었을 때 백엔드 개발자에게는 **도서 예약 API 설계**를, 안드로이드 앱 개발자에게는 **GPS 경로 기록**을 첫 맞춤 질문으로 물었습니다.

<details>
<summary>두 화면에 사용한 가상 이력서 원문</summary>

~~~text
### 동네 산책 지도
Kotlin, Jetpack Compose
- GPS로 산책 경로를 기록하는 안드로이드 앱을 개발했습니다.
- 오프라인에서도 지도를 볼 수 있도록 구현했습니다.

### 책방 예약 서비스
Java, Spring Boot, MySQL
- 도서 예약 API를 설계하고 개발했습니다.
- 데이터베이스 잠금으로 중복 예약을 막았습니다.
~~~

</details>

| 백엔드 개발자 | 안드로이드 앱 개발자 |
| :---: | :---: |
| ![책방 예약 서비스의 API 설계와 중복 예약 방지 질문](docs/screenshots/interview-backend.png) | ![동네 산책 지도의 GPS 기록과 오프라인 지도 구현 질문](docs/screenshots/interview-android.png) |

질문 아래의 근거가 실제 경험과 맞는지 확인하세요. 질문을 직접 고치면 기존 근거가 해제됩니다. 내용은 그대로 두고 표현만 다듬었다면 **기존 근거 유지**를 선택할 수 있습니다. 지원 정보를 그대로 둔 채 연습 방식이나 시간을 바꿔도 추가·수정한 질문과 제외한 항목은 유지됩니다.

### 질문별 연습과 실전 모의면접

| 질문별 연습 | 실전 모의면접 |
| --- | --- |
| 원하는 질문을 골라 답하고 바로 리포트를 봅니다. 전사를 고쳐 재분석하거나 이전 녹음과 비교할 수 있습니다. | 10분·20분·30분 중 최대 녹음 시간을 고릅니다. 답변 중에는 코칭을 끄고, 종료 후 종합 리포트에 질문별 보완점을 모아 보여 줍니다. |

![실전 모의면접에서 문항별 제한 시간과 전체 남은 시간을 표시하는 화면](docs/screenshots/interview-mock.png)

- **녹음과 제출** — 질문마다 녹음을 직접 시작합니다. 문항별 제한 시간에 도달하면 자동으로 제출합니다. 장치 준비와 분석 대기 시간은 차감하지 않습니다.
- **이어서 하기** — 답변을 제출한 뒤 중단했다면 같은 브라우저와 계정에서 홈이나 기존 세션을 엽니다. 진행 중인 면접의 다음 질문과 남은 시간을 불러옵니다. 기존 세션에서 시간 제한 없이 한 문항씩 연습할 수도 있습니다.
- **꼬리 질문 복습** — 답변에 따라 한 번 더 묻습니다. 원래 답변의 전사를 나중에 고쳐도 지난 꼬리 질문을 다시 풀 때는 녹음 당시의 문항을 보여 줍니다.

| 공고만으로 만든 면접 질문 | 중단한 모의면접 이어하기 |
| :---: | :---: |
| ![SQL 필수와 백엔드 개발을 근거로 만든 질문](docs/screenshots/interview-posting.png) | ![진행 중인 모의면접과 시간 제한 없는 연습을 선택하는 화면](docs/screenshots/interview-resume.png) |

### 답변을 고치고 다시 분석하기

녹음과 전달력 리포트가 저장되면 모의면접의 답변 내용 분석을 기다리는 동안 **전달력 리포트 먼저 보기**를 선택할 수 있습니다. 내용 분석이 실패해도 같은 회차에서 다시 시도할 수 있습니다.

1. 리포트의 **답변 내용 → 받아쓴 글 고치기**에서 녹음과 다르게 적힌 부분을 수정합니다.
2. 수정하는 동안 이전 분석과 꼬리 질문은 숨겨집니다. 결과가 늦게 도착해도 작성 중인 문장은 바뀌지 않습니다.
3. **수정한 답변 분석하기**를 누릅니다. 새 분석이 저장되면 수정한 문장과 해당 문장을 근거로 한 피드백을 함께 볼 수 있습니다.

| 전사 수정 중 | 리포트 관리 |
| :---: | :---: |
| ![수정한 전사를 임시 저장하고 다시 분석할 수 있는 면접 리포트](docs/screenshots/interview-draft.png) | ![마이페이지에서 말하기 연습 기록을 내보내는 화면](docs/screenshots/history-tools.png) |

## 연습과 복습

시작 가이드에서 연습할 분야를 고르면 해당 상황에 맞는 복습 예시가 나옵니다. 자유 말하기에서는 “주말에 그냥 좀 쉬었어요”를 “주말에 동네 공원을 걷고 카페에서 책을 읽었어요”처럼 다듬어 봅니다. 발표에서는 전달할 핵심을 먼저 말하는 연습을 합니다.

| 자유 말하기 · 한국어 일상 대화 | 발표 · 입력 모드 선택 |
| :---: | :---: |
| ![한국어로 주말 일과를 구체적으로 말하는 복습 예시](docs/screenshots/guide-conversation.png) | ![카메라, 아바타, 음성 모드](docs/screenshots/practice-modes.png) |
| **토익스피킹 · 사진 묘사** | **오픽 · 주제별 연습** |
| ![사진 자료와 준비 타이머](docs/screenshots/toeic-photo.png) | ![오픽 주제 선택](docs/screenshots/opic-topics.png) |
| **답변 복습 · 피드백** | **학습 기록 · 성장 분석** |
| ![녹음 재생, 전사 확인과 문법 교정 후보](docs/screenshots/review.png) | ![반복 연습에서 측정한 말하기 속도](docs/screenshots/growth.png) |

화면은 예시 계정과 가상 자료로 캡처했습니다. 데스크톱은 1440×900, 모바일은 390×844 크기의 Chrome에서 확인했습니다.

<details>
<summary><strong>모바일 화면 보기</strong></summary>

<table>
<tr><th>오늘의 학습</th><th>AI 면접</th><th>토익스피킹</th><th>오픽</th></tr>
<tr>
<td><img src="docs/screenshots/mobile/home.png" width="210" alt="모바일 학습 홈"></td>
<td><img src="docs/screenshots/mobile/interview-questions.png" width="210" alt="모바일 AI 면접 질문 선택"></td>
<td><img src="docs/screenshots/mobile/toeic-photo.png" width="210" alt="모바일 사진 묘사"></td>
<td><img src="docs/screenshots/mobile/opic-question.png" width="210" alt="모바일 오픽 질문"></td>
</tr>
</table>

</details>

[현재 화면 모음](docs/screenshots/) · [이전 버전 Frontend V1 화면 96장](docs/frontendver1/) · [Phase 5.2 전후 비교](artifacts/phase5.2/README.md)

## 계정과 학습 목표

- **로그인**할 때는 이메일과 비밀번호만 입력합니다. 이름은 회원가입 때 선택할 수 있고, 비워 두면 이메일 앞부분을 사용합니다. 마이페이지 → 계정에서 이름을 변경하면 다음 로그인에도 반영됩니다.
- **마이페이지 → 학습 설정 → 연습 분야**에서 면접·발표를 고르면 면접·발표일과 학습 목표를 정할 수 있습니다. 토익스피킹과 오픽을 고르면 목표 등급과 시험 예정일이 표시됩니다.
- **오늘의 학습**에서 최근 연습을 이어갑니다. 학습 기록과 목표가 없는 새 계정은 AI 면접부터 시작할 수 있습니다.

| 로그인 | 면접·발표 목표 설정 |
| :---: | :---: |
| ![이메일과 비밀번호로 로그인하는 화면](docs/screenshots/login.png) | ![면접·발표일과 구체적인 연습 목표를 설정하는 화면](docs/screenshots/goals.png) |

## 주요 기능

| 학습 영역 | 제공 기능 |
| --- | --- |
| [AI 면접](#ai-면접) | 직무별 질문, 답변에 따른 꼬리 질문, 실전 모의면접과 재답변 비교. 직접 한 일과 결과, 경험과 직무의 연결을 보여 주는 문장을 인용하며 답변 내용에 점수를 매기지 않습니다. |
| 자유 말하기 · 발표 | 한국어 발표 리허설과 자유 주제 연습. AI 면접과 함께 카메라·아바타·음성 모드, 실시간 코칭과 Agent 질문, 녹화 복기를 제공합니다. |
| 토익스피킹 | 지문 읽기, 사진 묘사, 질문 답변, 자료 활용, 의견 제시. 자체 제작 55문항, 11문항 모의고사 5세트와 유형별 집중 연습 |
| 오픽 | 관심 주제·유형별 연습, 자체 제작 159문항과 음원, 12·15문항 모의고사, 7문항 이후 난이도 재조정 |
| 답변 복습 | 녹음 재생, 단어 단위 전사 시각, 불확실 구간 확인, 문법 후보·수정 이유·표현 제안, 같은 문항 재연습과 이전 답변 비교 |
| 오늘의 학습·학습 기록 | 이전 연습 이어가기, 목표 관리, 주간 학습 활동, 답변과 리포트 기록, 성장 지표 |
| 마이페이지 | 프로필, 계정, 개인정보 및 저장 미디어 관리, 로그아웃 |

영어 시험 모의고사에서는 안내·질문·준비·답변 단계를 자동 진행하며 시험 중 AI 코칭을 제공하지 않습니다. 문제와 음원은 학습용으로 작성했으며 실제 시험기관의 기출문제나 공식 채점 시스템이 아닙니다.

### 말하기 코칭의 세 가지 입력 모드

| 모드 | 장치 | 화면·복기 미디어 | 분석 서버로 전달하는 미디어 |
| --- | --- | --- | --- |
| 카메라 | 카메라 + 마이크 | 실제 사용자 영상과 음성 | 원본 영상과 음성 |
| 아바타 | 카메라 + 마이크 | 고양이 VRM 영상과 음성 | 음성만, MP4 변환 요청 시 아바타 녹화본 |
| 음성 | 마이크 | 파형과 음성 녹음 | 음성만 |

아바타 모드의 원본 카메라 입력은 브라우저 내부 추적에 사용하며, 렌더링 오류 시 실제 얼굴로 자동 전환하지 않도록 구현했습니다. 카메라·아바타 모드의 비언어 신호는 수치로 전송합니다. 음성 모드는 카메라 권한을 요청하지 않으며 측정하지 않은 비언어 항목을 0점으로 처리하지 않습니다.

가상 입력의 화면, 녹화본, 저장소와 전송 경로에서 원본 카메라 표식이 검출되지 않았습니다. 실제 장치 및 다른 브라우저의 추가 검증은 남아 있으며 음성과 전사, 비언어 신호의 익명성을 보장하지 않습니다. [개인정보 검증 범위](artifacts/phase2/PRIVACY.md)

## 답변을 분석하고 다시 연습하기까지

```mermaid
flowchart LR
    A["질문 · 연습 모드 선택"] --> B["녹음 · 녹화"]
    B --> C["Whisper 전사 · 음성 측정"]
    C --> D["항목별 근거와 신뢰도 검토"]
    D --> E{"근거 충분?"}
    E -->|예| F["피드백 · 연습 제안"]
    E -->|아니오| G["원음과 불확실한 전사 구간 확인"]
    G --> H["확인 전사 기반 재분석"]
    H --> F
    F --> I["재연습 · 이전 답변 비교"]
    I --> B
```

| 설계 원칙 | 구현 |
| --- | --- |
| 전사 오류와 학습자의 오류 구분 | 자동 전사와 사용자가 확인한 문구를 분리해 보존합니다. 확인 전사로 재분석해도 원본 녹음과 자동 측정값은 유지합니다. |
| 측정과 해석 분리 | WPM, 필러, 침묵 등 측정값과 과제 수행 여부를 구분합니다. 근거가 부족하면 전체 답변을 추측하지 않고 해당 평가를 보류합니다. |
| 실제 답변에 근거한 교정 | 문법 후보, 의미를 방해하는 표현, 선택적인 문체 개선을 구분하고 원문과 이유를 제시합니다. 경험에 관한 피드백은 답변에서 인용한 문장과 함께 확인합니다. |
| 반복 학습 | 동일 질문의 녹음과 교정 후보를 비교합니다. 오류 횟수의 감소만으로 실력 향상을 단정하지 않습니다. |
| 저장 정책 분리 | 연습 모드에 맞는 미디어만 기록하며, 브라우저 기록과 서버 세션을 사용자별로 구분합니다. |

## 시스템 아키텍처

```mermaid
flowchart TD
    Web["Web · Vite + TypeScript"] --> Input["입력 모드 · MediaRecorder"]
    Input --> Vision["MediaPipe · Three.js / VRM"]
    Input --> API["audio-pipeline · FastAPI"]
    Vision -->|"비언어 신호"| API
    API -->|"실시간 신호"| Agg["aggregator · 이벤트 집계"]
    Agg --> Coach["coach · 규칙 코칭 / 종합 평가"]
    Coach --> LLM["Ollama"]
    API --> STT["FFmpeg · faster-whisper · 운율 분석"]
    STT --> Exams["TOEIC / OPIc · 근거 검토"]
    API <--> DB[("PostgreSQL · 계정 / 세션")]
    Coach --> API
    Exams --> API
    API --> Review["리포트 · 전사 검토 · 재연습"]
    Review <--> Store[("브라우저 · IndexedDB / LocalStorage")]
```

- **Frontend** · Vite, TypeScript, MediaPipe Tasks Vision, Three.js, three-vrm, MediaRecorder, Web Speech API
- **Backend** · FastAPI, PostgreSQL 16, WebSocket, FFmpeg, faster-whisper, librosa, Pydantic
- **Model** · Ollama 로컬 오픈웨이트 LLM, faster-whisper 로컬 STT
- **검증** · Python, Playwright / Chrome 가상 장치, 합성 음성, 별도 평가 표본

주요 구성은 `apps/web/`(학습 UI), `services/audio-pipeline/`(API·전사·시험 분석), `services/aggregator/`(실시간 신호), `services/coach/`(Agent·리포트), `packages/schema/`(공유 스키마)입니다. 새로운 코칭 시나리오는 `services/coach/rubrics/`의 YAML로 확장할 수 있습니다.

## 검증 결과

### AI 면접

| 검사 | 결과와 범위 |
| --- | --- |
| 브라우저 회귀 검사 | **31개 통과**. 가상 장치와 모의 서버 응답으로 로그인 전 메뉴 전환, 중복 제출과 재시도, 계정 조회 장애 중 초안 보존, 손상된 수치 처리, PDF 취소·교체, 저장 한도와 면접 삭제 등을 확인했습니다. |
| 프로젝트 선택 | 백엔드·안드로이드·마케팅·데이터 분석의 가상 프로젝트 4개를 조합한 124가지 입력에서 첫 프로젝트와 경험 문장 수가 예상과 일치했습니다. |
| 로컬 서버 통합 검사 | 임시 PostgreSQL, 로컬 모델, 가상 마이크로 녹음부터 리포트까지 확인했습니다. 모의면접은 첫 문항 시간을 단축하고 꼬리 질문을 고정해 자동 제출, 중단 후 재개, 종료와 기록 보존을 검사했습니다. |
| 답변 근거 확인 | 가상 답변 16개의 원문에서 근거 문장 판정 **32/32**, 합성 음성을 Whisper small로 전사한 뒤 항목 유무 판정 **30/32**가 수작업 기준과 일치했습니다. |

합성 음성에서는 직무 연결과 경험 사례를 각각 한 건씩 놓쳤습니다. 두 답변 검사는 판정 기준이 서로 다릅니다. 규칙을 다듬을 때 사용한 예시를 다시 검사한 결과이므로 실제 면접에서의 정확도를 추정하기 어렵습니다. [면접 검증 절차와 한계](artifacts/interview/README.md)

### 토익스피킹과 오픽

2026년 12월 19일 학습 품질 안정화(Phase 5.1) 검증 기준입니다. 전체 판정은 **Conditional Go — 녹음과 전사를 직접 확인하는 개인 학습 용도에 조건부 적합**입니다.

| 항목 | 결과 | 검증 조건 |
| --- | ---: | --- |
| 오픽 자동 과제 집합 일치 | 15/25 → **22/25 (88%)** | 별도 합성 답변, 자체 기준과 대조 |
| 토익스피킹 자동 요구 충족 여부 일치 | 14/23 → **14/23 (60.9%)** | 별도 합성 답변, 개선되지 않음 |
| 합성 원문 확인 후 과제 판단 일치 | 토익 23/23 · 오픽 24/25 | 실제 학습자 수정 성공률이 아님 |
| 정상 문장 필수 오교정 | 토익 0/19 · 오픽 0/21 | 제한된 별도 문장 표본 |
| 토익스피킹 모의고사 | 5세트 · 55/55문항 | 가상 장치, 단축 시간 및 모의 분석 |
| 오픽 모의고사 | 39/39문항 | 12·12·15문항, 단축 시간 |
| 오픽 실제 시간 모의고사 | 40분 · 12/12 녹음 저장 | Phase 5 기준, 가상 장치 |
| 기능 회귀 및 화면 배치 | 15개 실행 단위 · 배치 408건 오류 없음 | Phase 5.1, 지정 브라우저·뷰포트 |
| 빌드 | 통과 | 기존 Three.js 대형 번들 경고 잔존 |

각 시험의 과제 일치율은 서로 다른 판정 방식과 분모를 사용하며, 공식 시험 채점 정확도가 아닙니다. 오픽의 근거 없는 자동 평가 1건이 남았고, 토익스피킹의 정상 답변 과보류와 처리 지연도 관찰했습니다. 모델 및 신뢰도 정책의 변경 효과와 실패 사례를 함께 공개합니다.

공개 한국어 모어 화자 2명의 영어 낭독 16건에 대한 별도 STT 실험에서는 WER(단어 오류율)가 base 23.57%, small 19.29%, medium 13.57%였습니다. 즉흥 발화나 실제 시험 등급, 장기 학습 효과를 검증한 결과는 아닙니다. [모델 비교](artifacts/phase5.1/MODEL_COMPARISON.md) · [최종 검증 보고서](artifacts/phase5.1/VERIFICATION.md)

위 수치는 Phase 5.1 기준이며 Phase 5.2에서 평가 정책과 서버 코드를 바꾸지 않았습니다. Phase 5.2(화면 완성도와 학습 동선)에서는 7개 화면 크기의 배치 검사 335건, 실제 로컬 모델을 쓴 토익스피킹·오픽 학습 여정, 이전 단계 검증 21개 묶음을 다시 통과했고 판정은 Conditional Go입니다. 작업자의 자체 화면 검증이며 실제 학습자의 사용성 검증은 하지 않았습니다. [Phase 5.2 검증 결과](artifacts/phase5.2/VERIFICATION.md)

## 로컬 실행

### 요구사항

- Docker Desktop 또는 Docker Engine + Compose, Node.js 22.12 이상, [Ollama](https://ollama.com)
- 호스트 실행에는 Python 3.11과 FFmpeg 추가. 데스크톱 Chrome 권장
- 최초 설치와 모델 다운로드에 인터넷 연결 필요. Ollama `qwen3:4b` 약 2.5GB, Whisper base 145MB

### 설치

```bash
git clone https://github.com/zohijin-k/SpeakUp.git
cd SpeakUp
(cd apps/web && npm ci)
ollama pull qwen3:4b
ollama pull bge-m3        # 선택 사항. 면접 답변이 질문과 관련 있는지 확인

python3.11 -m venv .venv
.venv/bin/pip install -r services/audio-pipeline/requirements.txt -r services/coach/requirements.txt -r services/aggregator/requirements.txt
.venv/bin/python -c "from faster_whisper import download_model; download_model('base')"
```

### 실행

```bash
bash artifacts/phase6/run/speakup.sh start      # 점검, 빌드, 시작. 빠진 것이 있으면 원인과 해결 명령을 안내
bash artifacts/phase6/run/speakup.sh status     # 기능별 분석 가능 여부
bash artifacts/phase6/run/speakup.sh stop       # 종료. 계정과 기록은 유지
```

시작한 뒤 [로컬 학습 화면](http://127.0.0.1:8000/)을 엽니다.

점검만 하려면 `doctor`, 서비스를 컨테이너로 실행하려면 `start learn docker`를 씁니다. 두 방식은 같은 주소와 같은 데이터베이스를 씁니다. Whisper 모델은 `SPEAKUP_WHISPER=base|small|medium`으로 고르고, 한국어 답변의 최종 분석에는 `SPEAKUP_WHISPER_KO`(기본 `small`, 호스트 실행만)를 씁니다. [학습 시작 안내](artifacts/phase6.1/USER_START_GUIDE.md) · [설정과 차이](artifacts/phase6.1/ENVIRONMENT_CONFIGURATION.md)

<details>
<summary><strong>Docker Compose를 직접 실행</strong></summary>

```bash
cp .env.example .env
ollama pull qwen3:4b      # 오픽 의미 검토
ollama pull bge-m3        # 선택 사항. 면접 답변과 질문의 관련성 확인
ollama pull gemma3:4b     # 말하기 코칭의 Compose 기본값. 또는 .env에서 OLLAMA_MODEL=qwen3:4b
(cd apps/web && npm ci && npm run build)
docker compose up -d --build postgres audio aggregator coach
```

기본값은 `LLM_PROVIDER=ollama`, `STT_PROVIDER=local`, `OLLAMA_MODEL=gemma3:4b`, `OLLAMA_REVIEW_MODEL=qwen3:4b`, `WHISPER_MODEL=medium`입니다. 첫 시작 때 Whisper medium 약 1.5GB를 내려받습니다. audio와 coach 서비스는 `OLLAMA_BASE_URL`로 호스트의 Ollama에 연결합니다. `http://127.0.0.1:8000/api/health/ready`에서 기능별 준비 상태를 볼 수 있습니다.

</details>

API 키나 실제 사용자 데이터는 커밋하지 마세요. 서비스는 이 컴퓨터에서만 열리며, 공개 인터넷에 직접 노출하지 마세요.

> Phase 6.1에서 호스트와 Docker 실행의 로컬 모델 분석을 확인했습니다. macOS(Apple Silicon)에서만 검증했습니다. 같은 Whisper 모델이라도 두 방식의 전사가 일부 다를 수 있어, 이전 단계의 검증 수치는 호스트 실행 기준입니다. [모델 실행 차이](artifacts/phase6.1/MODEL_RUNTIME.md)

### 개발 서버와 웹 빌드

```bash
cd apps/web
npm ci
npm run dev    # http://127.0.0.1:5173/
npm run build
```

Vite 개발 서버는 실행 중인 audio 서비스(기본 8000)로 API 및 WebSocket 호출을 프록시합니다. 정적 빌드는 `services/audio-pipeline/app/static/`에 생성됩니다. Compose로 서빙하는 정적 화면을 업데이트할 때는 웹 빌드 후 `docker compose up -d --build audio`를 실행합니다.

<details>
<summary><strong>테스트와 재현</strong></summary>

```bash
# 저장소 루트에서 웹 빌드 확인
(cd apps/web && npm ci && npm run build)
```

[CI 설정](.github/workflows/ci.yml)은 웹 타입·빌드, Python 구문·미정의 이름, 면접 질문·저장 규칙과 가상 장치를 이용한 브라우저 회귀 검사를 실행합니다. 학습 흐름과 모델 평가는 별도 테스트 환경·로컬 모델·가상 입력이 필요합니다. [Phase 5.1 무음 재현 절차](artifacts/phase5.1/REPRODUCTION.md)에 분리된 DB, 고정 입력 및 테스트 방법이 있습니다. 실제 사용자 DB나 실제 카메라·마이크로 자동 검사를 실행하지 않습니다.

</details>

## 데이터와 현재 한계

- **작성 중인 전사**는 브라우저의 탭 저장소에 임시로 보관합니다. 계정 조회가 일시적으로 실패해도 같은 탭에서 같은 계정으로 리포트를 다시 열면 복원됩니다. 로그아웃하거나 계정이 바뀌거나 해당 면접 정보를 지우면 삭제됩니다. 저장 공간이 부족하면 기존 기록을 유지합니다. 공간을 확보한 뒤 다시 시도하세요.
- **일부 기록이 열리지 않을 때**는 마이페이지 → 개인정보 → 리포트 관리에서 말하기 기록을 내보낼 수 있습니다. 내보낸 파일에는 전사와 손상된 원본이 포함될 수 있습니다. 파일을 확인한 뒤 읽지 못한 기록만 정리할 수 있습니다. 녹음과 영상은 별도로 내려받으세요.

**면접 질문의 근거**를 확인하세요. 이력서 문장과 질문의 단어, 수치, 기술명을 대조해 원문에 없는 전제를 걸러냅니다. 예를 들어 예약 API 개발 경험만 적힌 경우, 전국에 배포했다거나 요금을 올렸다고 가정하는 테스트 문항은 제외했습니다. 표현이 크게 다르면 적절한 질문도 빠질 수 있고, 잘못된 가정이 남을 수도 있습니다.

- AI 면접은 제출한 이력서 파일과 전체 원문을 별도로 저장하지 않습니다. 지원처, 직무, 선택한 질문과 근거 문장은 세션에 저장됩니다. ‘지원 정보와 질문 지우기’는 서버의 해당 면접 정보와 현재 브라우저의 질문·답변 검토를 지웁니다. 같은 계정과 브라우저에서 열어 둔 다른 탭에도 삭제가 반영되며, 삭제된 질문은 다시 분석하지 않습니다. 직접 정한 제목과 녹음·전사·리포트에는 입력하거나 말한 정보가 남을 수 있습니다. 다른 브라우저 프로필에 저장된 기록은 해당 프로필에서 별도로 지워야 합니다.
- PostgreSQL은 계정과 말하기 코칭 세션, 리포트 스냅샷 및 Agent 대화 기록을 관리합니다. 시험 녹음과 학습 기록은 현재 브라우저 프로필·서비스 주소·계정에 귀속됩니다. 브라우저 사이트 데이터 삭제 시 로컬 기록이 사라질 수 있으며 기기 간 동기화를 제공하지 않습니다.
- 실제 비원어민 학습자의 즉흥 발화, 물리 카메라·마이크, 독립 사람 평가 및 장기 사용 효과는 검증하지 않았습니다.
- 공식 TOEIC Speaking / OPIc 등급 예측, 정밀 발음 채점 및 무인 자동 채점은 제공하지 않습니다.
- 현재 공개 운영 서비스가 아니라 로컬 개발 및 개인 학습을 위한 검증 버전입니다.

## 상세 문서

- [AI 면접 검증 기록](artifacts/interview/README.md) · [사용성 검사 기록표](artifacts/interview/participant-check.csv)
- [말하기 코칭 모드 구조와 검증](artifacts/phase2/README.md) · [미디어 보호](artifacts/phase2/PRIVACY.md)
- [토익스피킹 엔진·문항·음원](artifacts/phase4/README.md) · [오픽 엔진·문항·음원](artifacts/phase5/README.md)
- [학습 신뢰성 개선](artifacts/phase5.1/README.md) · [실패 사례](artifacts/phase5.1/FAILURE_CASES.md) · [사용자 검증 계획](artifacts/phase5.1/USER_TEST_PLAN.md)
- [화면 완성도와 학습 동선 개선](artifacts/phase5.2/README.md) · [남은 문제](artifacts/phase5.2/ISSUES_AND_RISKS.md)
- [실행 환경 안정화](artifacts/phase6.1/README.md) · [실패와 복구](artifacts/phase6.1/RECOVERY_VERIFICATION.md)
- [Frontend V1 전체 화면](docs/frontendver1/)

## 개발 이력과 기여

- `main` — 최신 통합 버전
- `develop` — 후속 개발
- [`contest`](https://github.com/zohijin-k/SpeakUp/tree/contest) — 경진대회 제출 당시 원본 보존
- 주요 개발 기준점 · [Phase 2 · 연습 모드](https://github.com/zohijin-k/SpeakUp/commit/b612a4a), [Phase 3 · 학습 공간](https://github.com/zohijin-k/SpeakUp/commit/eed7977), [Phase 4 · 토익스피킹](https://github.com/zohijin-k/SpeakUp/commit/13fa66a), [Phase 4.3 · UI](https://github.com/zohijin-k/SpeakUp/commit/25e5caf), [Phase 5 · 오픽](https://github.com/zohijin-k/SpeakUp/commit/743e382), [Phase 5.1 · 학습 신뢰성](https://github.com/zohijin-k/SpeakUp/commit/03908c1), [Frontend V1](https://github.com/zohijin-k/SpeakUp/commit/5ab13de)

기존 팀 프로젝트의 기여자와 Git 이력을 유지하며 기능을 확장합니다. [기여 안내](CONTRIBUTING.md)

프로젝트 코드는 [MIT License](LICENSE)를 따릅니다. 제3자 소프트웨어, 모델 및 학습 자료는 각각의 이용 조건을 따릅니다. [Third-Party Notices](THIRD_PARTY_NOTICES.md) 및 시험별 자료 출처를 참고하세요.
