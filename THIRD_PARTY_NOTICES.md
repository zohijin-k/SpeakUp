# Third-Party Notices

SpeakUp 자체 소스 코드는 [MIT 라이선스](LICENSE)를 따릅니다. 외부 라이브러리와 모델에는 각 배포자의 조건이 적용됩니다. [아바타](#아바타)와 [영어 연습 자료](#영어-연습-자료)의 출처와 이용 범위는 아래에서 구분해 안내합니다.

## Frontend (apps/web)

| 패키지 | 라이선스 | 용도 |
|---|---|---|
| [@mediapipe/tasks-vision](https://github.com/google-ai-edge/mediapipe) | Apache-2.0 | 시선·자세·표정·제스처 landmark 추출 |
| [three](https://github.com/mrdoob/three.js) | MIT | 3D 렌더링 |
| [@pixiv/three-vrm](https://github.com/pixiv/three-vrm) | MIT | VRM 아바타 로딩/리타게팅 |
| [zod](https://github.com/colinhacks/zod) | MIT | 런타임 스키마 검증 |
| [vite](https://github.com/vitejs/vite) | MIT | 빌드 도구 (dev) |
| [typescript](https://github.com/microsoft/TypeScript) | Apache-2.0 | 언어/컴파일러 (dev) |

## Backend (services/*)

| 패키지 | 라이선스 | 용도 |
|---|---|---|
| [FastAPI](https://github.com/fastapi/fastapi) | MIT | API 서버 |
| [uvicorn](https://github.com/encode/uvicorn) | BSD-3-Clause | ASGI 서버 |
| [pydantic](https://github.com/pydantic/pydantic) | MIT | 데이터 검증/스키마 |
| [faster-whisper](https://github.com/SYSTRAN/faster-whisper) | MIT | 로컬 STT |
| [librosa](https://github.com/librosa/librosa) | ISC | prosody(운율) 분석 |
| [soundfile](https://github.com/bastibe/python-soundfile) | BSD-3-Clause | 오디오 I/O |
| [psycopg](https://github.com/psycopg/psycopg) | LGPL-3.0 | PostgreSQL 드라이버 (라이브러리로만 사용, 수정 없음) |
| [httpx](https://github.com/encode/httpx) | BSD-3-Clause | 서비스 간 HTTP 클라이언트 |
| [PyYAML](https://github.com/yaml/pyyaml) | MIT | rubric YAML 파싱 |
| [openai (SDK)](https://github.com/openai/openai-python) | Apache-2.0 | OpenAI 호환 LLM/STT API 클라이언트 |
| [google-genai (SDK)](https://github.com/googleapis/python-genai) | Apache-2.0 | Gemini API 클라이언트 |
| [anthropic (SDK)](https://github.com/anthropics/anthropic-sdk-python) | MIT | Claude API 클라이언트 |
| [python-multipart](https://github.com/Kludex/python-multipart) | Apache-2.0 | 파일 업로드 파싱 |

## 시스템 구성요소 (Docker 이미지 내)

| 소프트웨어 | 라이선스 | 용도 |
|---|---|---|
| [PostgreSQL 16](https://www.postgresql.org/about/licence/) | PostgreSQL License | 데이터 저장 |
| [FFmpeg](https://ffmpeg.org/legal.html) | LGPL-2.1+ (Debian 빌드) | 오디오 추출, MP4 변환 — 별도 프로세스로 호출하며 링크하지 않음 |
| [Python 3.11 (python:3.11-slim)](https://docs.python.org/3/license.html) | PSF-2.0 | 백엔드 런타임 |

## 브라우저 내장 API

Web Speech API, MediaRecorder, WebSocket 등 브라우저 표준 API는 별도 라이선스
고지 대상이 아닙니다.

## 아바타

두 VRM 파일은 [VRM Public License 1.0](https://vrm.dev/licenses/1.0/)과 각 파일에 저장된 `VRMC_vrm.meta` 설정을 따릅니다. [VRM 1.0 사양](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/meta.md)에 따라 생략된 항목에는 기본값이 적용됩니다.

| 파일 | 제작자와 출처 | 사용 범위 |
|---|---|---|
| [cat.vrm](apps/web/public/avatars/cat.vrm) · 기본 아바타 | SpeakUp · [AI의 도움을 받아 Three.js로 제작한 고양이](apps/web/scripts/cat.mjs) | 개인은 비영리 목적으로 아바타를 사용하고 원본을 재배포할 수 있습니다. 출처 표시가 필요하며 모델 수정과 상업적 이용은 허용하지 않습니다. |
| [default.vrm](apps/web/public/avatars/default.vrm) · 선택 아바타 | © 2022 pixiv Inc. · [VRM1_Constraint_Twist_Sample v1.0.1](https://github.com/vrm-c/vrm-specification/tree/master/samples/VRM1_Constraint_Twist_Sample) | 누구나 아바타로 사용 가능. 기업의 상업적 이용, 원본 재배포와 수정본 재배포 허용. 출처 표시 선택. 반사회적 행위와 혐오 표현 용도 금지. |

`default.vrm`은 배포 파일명만 변경했습니다. [공식 샘플](https://github.com/vrm-c/vrm-specification/blob/master/samples/VRM1_Constraint_Twist_Sample/vrm/VRM1_Constraint_Twist_Sample.vrm)과 동일한 Git 객체 ID는 `8ee8717df1af676c4ab89c2344d5bcd907d039f9`입니다. [아바타 안내](apps/web/public/avatars/README.md)에서 선택 방법과 생성 명령을 확인할 수 있습니다.

## 영어 연습 자료

SpeakUp은 독립적인 말하기 연습 도구입니다. TOEIC Speaking과 OPIc은 연습 형식을 설명하기 위해 사용한 명칭입니다. 시험기관의 공식 문항·음원·교재 이미지를 포함하지 않으며 공식 점수나 등급을 제공하지 않습니다.

| 자료 | 출처와 제작 방식 |
|---|---|
| [토익스피킹 55문항](services/audio-pipeline/app/toeic_bank.py) | 지문·질문·일정표·안내를 SpeakUp에서 작성했습니다. [문항 구성과 제작 기록](artifacts/phase4/README.md) |
| [사진 묘사 이미지 10장](apps/web/public/toeic/) | `photo-0.jpg`부터 `photo-9.jpg`까지 OpenAI 이미지 생성 도구로 제작한 가상 장면입니다. |
| [오픽 159문항](services/audio-pipeline/app/interviews.txt) | 생성형 AI를 활용해 영어 질문과 한국어 과제 단서를 작성했습니다. [문항 제작 기록](artifacts/phase5/QUESTION_QUALITY.md) · [시험 형식 참고 자료](artifacts/phase5/OFFICIAL_FORMAT.md) |
| [토익스피킹 MP3 50개](apps/web/public/toeic/) | 질문 35개, 상황 설명 10개, 공통 안내 5개를 [로컬에서 합성](artifacts/phase4/tests/narrate.py)했습니다. |
| [오픽 MP3 161개](apps/web/public/opic/) | [현재 문항 음원 159개](artifacts/phase5/tests/narrate.py)와 [이전 연습용 음원](artifacts/phase4.3/README.md) `park.mp3`, `trip.mp3` 두 개입니다. |

음원 제작에는 [Piper](https://github.com/OHF-Voice/piper1-gpl)와 [en_US-ljspeech-medium](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/ljspeech/medium/MODEL_CARD)을 사용했습니다. 앱에는 합성한 MP3를 포함하며 Piper 실행 파일과 음성 모델은 포함하지 않습니다. 모델 카드의 퍼블릭 도메인 표기는 학습 원자료인 [LJ Speech Dataset](https://keithito.com/LJ-Speech-Dataset/)에 해당합니다.

**검증용 자료** · [L2-ARCTIC](https://doi.org/10.21437/Interspeech.2018-1110) 음성은 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)에 따라 로컬 비상업 검증에서만 사용했습니다. 원본 음성은 앱과 저장소에 포함하지 않습니다. [자료 출처와 측정 방법](artifacts/phase5.1/MODEL_COMPARISON.md)

## 외부 API 서비스

전북 AI 학생 API, Google Gemini API, Anthropic Claude API는 소프트웨어 배포물이
아닌 외부 서비스이며, 각 서비스 약관에 따라 사용자가 직접 API 키를 발급받아
사용합니다. API 키는 저장소에 포함되지 않습니다.
