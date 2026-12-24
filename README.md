# SpeakUp

**내 이력서로 모의면접을 보고, 녹음을 들으며 답변을 고쳐 다시 말해 보는 로컬 AI 말하기 코치**

[실행 화면](#실행-화면) · [로컬 실행](#로컬-실행) · [시스템 구조](#시스템-구조) · [검증 결과](#검증-결과) · **[사람 검증표](docs/HUMAN_VERIFICATION.md)**

SpeakUp은 2026 전북대학교 SW경진대회 동상 수상작으로 시작한 팀 프로젝트입니다. [경진대회 버전](https://github.com/zohijin-k/SpeakUp/tree/contest)의 면접·발표 코칭에 자유 말하기, 토익스피킹, 오픽과 답변 비교 기능을 더했습니다. 기본 설정에서는 음성 인식과 AI 코칭을 내 컴퓨터에서 실행하며 유료 API 키가 필요 없습니다.

## 실행 화면

![AI 면접, 자유 말하기, 발표, 토익스피킹, 오픽을 선택하는 SpeakUp 홈](docs/screenshots/home.png)

### 같은 이력서로 다른 직무에 지원하면

[가상 이력서](docs/screenshots/interview-setup.png)에 책방 예약 서비스와 산책 지도 앱을 함께 적고 지원 직무만 바꿨습니다. 백엔드 면접에서는 **도서 예약 API 설계**를, 안드로이드 면접에서는 **GPS 경로 기록**을 먼저 물었습니다.

| 백엔드 개발자 | 안드로이드 앱 개발자 |
| :---: | :---: |
| ![도서 예약 API를 근거로 만든 면접 질문](docs/screenshots/interview-backend.png) | ![산책 경로 기록을 근거로 만든 면접 질문](docs/screenshots/interview-android.png) |

질문 아래에서 이력서나 채용 공고의 근거 문장을 확인하고 질문을 고르거나 직접 수정합니다. 이력서가 없어도 직무만 입력해 공통 질문으로 시작할 수 있습니다.

### 답변을 녹음하고 다시 말하기

| 실전 모의면접 | 답변 복습 |
| :---: | :---: |
| ![문항별 제한 시간과 전체 남은 시간이 표시된 모의면접](docs/screenshots/interview-mock.png) | ![녹음을 대조하며 면접 답변의 전사를 고치는 화면](docs/screenshots/interview-draft.png) |

1. **연습 방식을 고릅니다.** 질문별 연습은 한 답변씩 복습합니다. 실전 모의면접은 10분·20분·30분 중 하나를 선택하고, 답변 중 코칭 없이 꼬리 질문까지 진행합니다.
2. **리포트에서 근거를 확인합니다.** 직접 한 일과 그 결과가 어느 문장에 드러나는지 살펴봅니다. 녹음과 다르게 적힌 부분은 **받아쓴 글 고치기**에서 수정합니다.
3. **같은 질문에 다시 답합니다.** 이전 녹음과 비교해 내 역할이 더 분명해졌는지, 빠졌던 결과를 설명했는지 확인합니다.

### 발표와 영어 말하기

| 자유 말하기·발표 | 토익스피킹 |
| :---: | :---: |
| ![카메라, 아바타, 음성 중 녹화 방식을 선택하는 화면](docs/screenshots/practice-modes.png) | ![사진을 보며 답변을 준비하는 토익스피킹 연습](docs/screenshots/toeic-photo.png) |
| **오픽** | **영어 답변 복습** |
| ![관심 주제별 오픽 연습](docs/screenshots/opic-topics.png) | ![녹음 재생 아래에 먼저 고칠 표현, 자동 전사와 예시 답변이 이어지는 복습 화면](docs/screenshots/review.png) |

- **자유 말하기·발표**에서는 말 속도, 침묵, 필러 표현 등 연습할 항목을 고릅니다. 카메라와 아바타 모드에서는 시선과 동작도 확인할 수 있습니다. 8초 이상 녹음했지만 말한 내용이 거의 없으면 속도를 평가하는 대신 이어서 무엇을 말할지 안내합니다. 리포트는 전달 방식과 함께 이야기 내용도 살펴봅니다. 자유 말하기에서는 있었던 일·이유나 과정·느낌이나 생각을, 발표에서는 주제나 주장·근거나 사례·마무리를 찾아 내가 말한 문장 그대로 보여 주고, 찾지 못한 항목에는 다음에 덧붙일 말을 제안합니다. 내용은 점수에 넣지 않으며, 표현이나 받아쓰기에 따라 말한 내용을 놓칠 수 있습니다. [이야기 내용 리포트 보기](docs/screenshots/story-feedback.png)
- **토익스피킹**은 5개 유형의 자체 제작 문항 55개를 유형별로 연습하거나 11문항씩 5세트의 모의고사로 풀 수 있습니다. 녹음을 마치면 먼저 고칠 점과 예시 답변을 보여 주고, 전사 수정은 필요할 때만 합니다.
- **오픽**은 관심 주제와 난이도에 맞춰 자체 제작 문항 159개로 연습합니다. 12문항 또는 15문항 모의고사에서는 7번째 답변 후 난이도를 조정할 수 있습니다.
- **영어 복습**에서는 밑줄 친 단어를 눌러 해당 구간을 듣습니다. 실제로 말한 내용대로 전사를 수정하면 원본 녹음과 자동 전사를 유지한 채 과제 충족 여부와 문법을 다시 검토합니다.

화면은 가상 자료와 예시 계정으로 촬영했습니다. [모바일 화면 보기](docs/screenshots/mobile/) · [학습 기록과 성장 분석](docs/screenshots/growth.png)

## 로컬 실행

macOS 또는 Linux의 Bash 환경에서 Node.js 22.12 이상, Python 3.11, FFmpeg, Docker와 Compose, [Ollama](https://ollama.com)가 필요합니다. Docker와 Ollama를 먼저 실행하세요. 최초 설치와 모델 다운로드에는 인터넷 연결이 필요합니다.

```bash
git clone https://github.com/zohijin-k/SpeakUp.git
cd SpeakUp
(cd apps/web && npm ci)

python3.11 -m venv .venv
.venv/bin/python -m pip install -r services/audio-pipeline/requirements.txt \
  -r services/coach/requirements.txt -r services/aggregator/requirements.txt
.venv/bin/python -c "from faster_whisper import download_model; download_model('base'); download_model('small')"
ollama pull qwen3:4b

bash artifacts/phase6/run/speakup.sh doctor
bash artifacts/phase6/run/speakup.sh start
```

Chrome에서 [SpeakUp 열기](http://127.0.0.1:8000/) → 회원가입 → **AI 면접 시작**을 선택하세요. 첫 연습은 마이크만 사용하는 **음성** 모드로 시작할 수 있습니다. 질문과 답변의 관련성 검사도 사용하려면 `ollama pull bge-m3`로 모델을 추가하세요.

| 할 일 | 저장소 루트에서 실행할 명령 |
| --- | --- |
| 기능별 준비 상태 확인 | `bash artifacts/phase6/run/speakup.sh status` |
| 계정과 기록을 유지하고 종료 | `bash artifacts/phase6/run/speakup.sh stop` |
| 백엔드를 컨테이너로 실행 | `bash artifacts/phase6/run/speakup.sh start learn docker` |

[시작과 문제 해결](artifacts/phase6.1/USER_START_GUIDE.md) · [모델과 실행 환경 설정](artifacts/phase6.1/ENVIRONMENT_CONFIGURATION.md)

### Mac 앱

Dock에서 SpeakUp을 열면 학습 서버를 켜고 앱 창에서 바로 연습합니다. 토익스피킹만 연습한다면 위 명령에서 Whisper 모델 다운로드까지만 마친 뒤 [Mac 앱을 설치](macos/README.md#설치와-점검)하세요. 토익스피킹에는 Ollama가 필요하지 않습니다. 오픽, 면접, 자유 말하기와 발표의 AI 코칭도 사용하려면 Ollama와 모델까지 준비하세요.

앱과 Chrome은 녹음과 학습 기록을 따로 저장합니다. Chrome의 토익스피킹 기록은 [앱으로 옮길 수 있습니다](macos/README.md#기존-chrome-토스-기록-가져오기).

## 시스템 구조

```mermaid
flowchart LR
  Web["브라우저 · TypeScript / Vite"] -->|"녹음·녹화"| API["FastAPI · audio-pipeline"]
  Web --> Vision["MediaPipe · Three.js / VRM"]
  Vision -->|"시선·표정·동작 수치"| API
  API --> Speech["FFmpeg · faster-whisper · librosa"]
  API --> Agg["실시간 신호 집계 · aggregator"]
  Agg --> Coach["코칭·리포트 · coach"]
  API --> Coach
  Coach --> LLM["Ollama"]
  API <-->|"계정·세션"| DB[("PostgreSQL")]
  Web <-->|"녹음·학습 기록"| Local[("브라우저 저장소")]
```

### 무엇이 저장되나요?

| 연습 모드 | 필요한 장치 | 녹화와 분석 |
| --- | --- | --- |
| 카메라 | 카메라·마이크 | 실제 영상과 음성을 녹화하고 로컬 서버로 보냅니다. |
| 아바타 | 카메라·마이크 | 브라우저에서 얼굴과 동작을 추적해 아바타를 녹화합니다. 음성 분석에는 마이크 녹음을, MP4 변환에는 아바타 영상을 보냅니다. |
| 음성 | 마이크 | 음성만 녹음합니다. 측정하지 않은 시선과 동작은 평가에서 제외합니다. |

녹화 분석과 MP4 변환은 파일당 2GB까지 받습니다. 브라우저 기본 화질(약 2.5Mbps)로 60분을 녹화하면 약 1.1GB입니다. 변환이 30분을 넘으면 중단합니다. 새 계정의 비밀번호는 8자 이상이며, 로그인을 10번 틀리면 최대 5분 동안 기다려야 합니다. [제한값](services/audio-pipeline/app/uploads.py) · [검사](services/audio-pipeline/tests/test_limits.py)

이력서 파일과 전체 원문은 따로 저장하지 않습니다. 선택한 질문과 근거 문장, 지원 정보는 서버의 면접 세션에 남습니다. **지원 정보와 질문 지우기**를 실행해도 녹음이나 리포트에 직접 말한 정보가 남을 수 있습니다.

녹음과 시험 기록을 다시 열려면 **같은 주소, 브라우저 프로필, 계정**을 사용하세요. 기기 간 자동 동기화는 지원하지 않습니다. 사이트 데이터를 지우기 전에 필요한 녹음과 영상을 별도로 내려받으세요. [미디어 처리와 검증 범위](artifacts/phase2/PRIVACY.md)

## 검증 결과

2026년 12월 21일, 가상 카메라·마이크와 합성 음성으로 로컬에서 확인했습니다. Whisper base·small과 Ollama Qwen3 4B를 사용했습니다.

| 검사 | 확인한 결과 |
| --- | --- |
| 60분 연속 녹화 | 가상 카메라 320×240, 15fps와 음성 파일을 끝까지 디코딩했습니다. 0.5초 초과 간격은 0회, 최대 영상 프레임 간격은 157ms였습니다. |
| 영상·음성 동기화 | 부하를 준 60초 검사에서 빛과 소리 표식 30쌍을 모두 검출했습니다. 최대 시차는 WebM 27.58ms, MP4 24.58ms였습니다. |
| 동시 코칭 | 서로 다른 요청 8건에 모두 응답했습니다. 마지막 실행에서 모델이 2건을 작성하고 5건은 측정값에 맞는 안내를 골랐습니다. 1건은 대기 시간이 길어져 ‘기본 연습 안내’를 표시했습니다. |
| 답변을 기다리다 나간 경우 | 대기 중이던 요청은 모델을 실행하지 않고 취소합니다. 웹 서버와 코치 서버를 함께 띄우고 모델만 대체해 확인했습니다. 연습 종료와 리포트 저장은 창을 닫아도 계속됩니다. [검사](services/audio-pipeline/tests/test_disconnect.py) |
| 웹 화면과 동작 | 회귀 검사 50건, 7개 화면 크기의 배치 검사 335건을 통과했습니다. Chromium·Firefox·WebKit에서 녹화와 재생을 확인했습니다. |

12월 23일에는 Mac 앱의 재생을 따로 확인했습니다. [창 테스트](macos/tests/WindowTest.swift)가 합성 녹음으로 토익스피킹과 리포트의 재생 음량, 리포트 영상과 소리의 시차를 검사합니다. 실제 녹음도 리포트에서 울림 없이 재생됐습니다. 60분 녹음은 재생을 누른 뒤 소리가 준비되기까지 약 6초 걸립니다. Safari 브라우저에서는 소리를 확인하지 않았습니다.

### 영어 답변을 어디까지 판정할 수 있나요?

[12월 21일 문항별 판정](artifacts/phase5.1/evidence/20261221.tsv) · [집계 코드](artifacts/phase5.1/tests/current_results.py) · [12월 19일 이전 기록](artifacts/phase5.1/evidence/final-after.log)

[기준 표본](artifacts/phase5.1/tests/final.tsv)에서 무음 대조군 2건은 판정을 보류했습니다. 나머지 48건은 음성을 그대로 분석한 결과와 정확한 기준 전사를 입력한 결과를 각각 비교했습니다.

| 검사 항목 | 자동 음성 분석 | 기준 전사로 재검토 |
| --- | ---: | ---: |
| 토익스피킹 요구 충족 여부 일치 | 19/23 | 23/23 |
| 오픽 수행 과제 목록 일치 | 24/25 | 25/25 |
| 문법 오류 발견 | 4/8 | 8/8 |

저장소 루트에서 `python3 artifacts/phase5.1/tests/current_results.py`로 기존 결과를 다시 집계합니다. 음성에서 불일치한 문항은 t06·t15·t16·t20·o21이며, 문법 오류는 4건을 놓쳤고 오탐은 없었습니다. 같은 표본을 사용한 회귀 평가입니다. 12월 19일 기록과의 차이를 새 교정 규칙의 성능 향상으로 해석할 수 없습니다.

[실행 스크립트](artifacts/phase5.1/tests/run.py)의 기본 설정은 Whisper base, CPU int8입니다. [검토한 코드](https://github.com/zohijin-k/SpeakUp/commit/9001adaf0bc3f35702c00755f89a021e58186790)와 별도로 당시 실행 파일의 커밋, 문항별 보조 모델과 재시도 횟수는 원본에 남아 있지 않습니다. 표의 state는 전사 검토 결과, status는 과제 판정입니다. 원본 로그가 있으면 `python3 artifacts/phase5.1/tests/score.py final current`로 음원 지문과 질문을 대조한 뒤 집계 명령에 `artifacts/phase5.1/evidence`를 인자로 추가해 표를 다시 생성합니다.

[수량 표현 검사](artifacts/phase5.1/tests/quantities.py)는 별도입니다. 세 교정 경로에서 “discussed about twelve options” 등 근삿값 50건을 보존하고 “discussed about the plan” 등 4건을 교정합니다.

자동 전사가 불확실하면 판정을 보류하거나 일부 근거만 표시합니다. 이 수치는 합성 답변에 대한 자체 기준과의 일치 건수입니다. 공식 시험 등급 예측이나 발음 채점은 제공하지 않습니다.

**[사람 검증표 열기](docs/HUMAN_VERIFICATION.md)** · 실제 기기에서 입 모양과 소리가 맞는지, 피드백이 발화의 의미를 보존하는지, 처음 쓰는 사람이 혼자 복습할 수 있는지 등 20개 항목을 직접 기록할 수 있습니다.

[기여 안내](CONTRIBUTING.md) · [자동 검사 설정](.github/workflows/ci.yml) · [소스 코드 · MIT](LICENSE) · [아바타와 영어 학습 자료](THIRD_PARTY_NOTICES.md#아바타) · [외부 소프트웨어](THIRD_PARTY_NOTICES.md)
