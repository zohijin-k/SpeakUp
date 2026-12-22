# SpeakUp · 토익스피킹 바로 열기

**SpeakUp**을 열면 로컬 학습 서버가 준비된 뒤 Chrome에서 토익스피킹 집중 연습으로 이동합니다. 처음에는 로그인한 뒤 연습하세요. Dock 아이콘을 다시 누르면 연습, 모의고사, 복습 기록을 선택할 수 있습니다. 마이크는 연습 화면에서 직접 녹음을 시작할 때 사용합니다.

- **종료**는 SpeakUp 창의 서버 종료 버튼 또는 ⌘Q를 사용합니다. 녹음과 분석이 끝난 뒤 확인하세요. Chrome 탭을 닫아도 분석 중인 서버를 자동으로 중지하지 않습니다.
- 앱은 기존 학습용 주소 `http://127.0.0.1:8000/toeic.html`을 사용합니다. 계정은 PostgreSQL에, 토익스피킹 녹음과 기록은 Chrome 프로필의 IndexedDB에 남습니다. 같은 프로필을 사용하고 사이트 데이터를 유지하세요.
- Docker Desktop이 꺼져 있으면 실행합니다. 종료할 때는 학습 프로세스와 다른 연결이 없는 SpeakUp 전용 PostgreSQL 컨테이너만 중지합니다. 볼륨과 Docker Desktop, Ollama, MAPI는 유지합니다.
- 토스에는 로컬 Whisper를 사용합니다. 오픽과 자유 말하기도 사용하려면 Ollama와 해당 모델을 별도로 준비하세요. 앱에서는 코칭 모델을 미리 적재하거나 검증용 서버를 열지 않습니다.
- MAPI 메뉴 앱이 설치되어 있다면 **SpeakUp · 토익스피킹**에서도 시작과 종료를 요청할 수 있습니다. 이 메뉴는 로컬 앱 상태만 읽습니다. 자동 관측 경로나 실패 알림을 추가하지 않습니다.

## 설치와 점검

[로컬 실행 준비](../README.md#로컬-실행)를 마친 맥에서 Xcode Command Line Tools와 Chrome을 사용합니다. 기존 학습용 폴더에 두고 저장소 루트에서 실행하세요.

```sh
bash macos/build.sh
open build/SpeakUp.app
```

MAPI 연동용 설치 위치는 `~/Applications/SpeakUp.app`입니다. 앱을 종료한 뒤 빌드 결과를 복사하세요. 빌드 시점의 원본 폴더를 사용하므로 폴더를 이동하면 다시 빌드합니다. 앱 실행 로그는 `~/SpeakUp-private/phase6/run/launcher.log`에 저장합니다. 앱에는 계정, 키, 모델 파일이 포함되지 않습니다.
