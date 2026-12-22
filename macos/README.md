# SpeakUp · 토익스피킹 바로 열기

**SpeakUp**을 열면 로컬 학습 서버가 준비된 뒤 Chrome에서 토익스피킹 집중 연습으로 이동합니다. 처음에는 로그인한 뒤 연습하세요. Dock 아이콘을 다시 누르면 연습, 모의고사, 복습 기록을 선택할 수 있습니다. 마이크는 연습 화면에서 직접 녹음을 시작할 때 사용합니다.

- **종료**는 SpeakUp 창의 서버 종료 버튼 또는 ⌘Q를 사용합니다. 녹음과 분석이 끝난 뒤 확인하세요. Chrome 탭을 닫아도 분석 중인 서버를 자동으로 중지하지 않습니다.
- 앱은 기존 학습용 주소 `http://127.0.0.1:8000/toeic.html`을 사용합니다. 계정은 PostgreSQL에, 토익스피킹 녹음과 기록은 Chrome 프로필의 IndexedDB에 남습니다. 같은 프로필을 사용하고 사이트 데이터를 유지하세요.
- Docker Desktop이 꺼져 있으면 실행합니다. 종료할 때는 학습 프로세스와 다른 연결이 없는 SpeakUp 전용 PostgreSQL 컨테이너만 중지합니다. 학습 데이터 볼륨, Docker Desktop, Ollama와 다른 서비스는 유지합니다.
- 토스에는 로컬 Whisper를 사용합니다. 오픽과 자유 말하기도 사용하려면 Ollama와 해당 모델을 별도로 준비하세요. 앱에서는 코칭 모델을 미리 적재하거나 검증용 서버를 열지 않습니다.

## 설치와 점검

[로컬 실행 준비](../README.md#로컬-실행)에서 웹 의존성, Python 가상 환경, Whisper 모델까지 설치하세요. macOS에 Xcode Command Line Tools, Chrome, FFmpeg와 Docker Desktop이 필요합니다. 토익스피킹만 사용할 때는 Ollama 설치와 터미널의 서버 시작 명령을 건너뜁니다.

저장소 루트에서 다음 명령을 실행합니다.

```sh
bash macos/build.sh
open build/SpeakUp.app
```

Dock에 고정하려면 앱을 종료한 뒤 Finder에서 `build/SpeakUp.app`을 홈 폴더의 `Applications`로 복사하세요. 복사한 앱을 열고 Dock 아이콘을 우클릭해 **옵션 → Dock에 유지**를 선택합니다.

앱은 빌드할 때의 저장소 경로를 기억합니다. 폴더를 옮겼다면 새 위치에서 다시 빌드하고 앱을 교체하세요. 다른 맥에서는 소스에서 새로 빌드하세요.

앱 실행 로그는 `~/SpeakUp-private/phase6/run/launcher.log`에 저장합니다. 앱에는 계정, 키, 모델 파일이 포함되지 않습니다.
