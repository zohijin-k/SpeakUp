# Phase 1.1 재현과 수동 확인

루트에서 실행한다. 승인된 합성 입력의 위치와 해시는 [inputs.sha256](evidence/inputs.sha256)에 있다. 원본 미디어, 모델, DB, 개인 설정은 커밋에 포함하지 않았다. 새 환경에는 기존 독립 검증 자산과 Phase 1에서 만들어 둔 4.5초 합성 WAV 여섯 개를 별도로 제공해야 한다. 이 파일을 실제 사용자 녹음으로 대체하지 않는다.

## 준비

macOS에서 Python 3.11, Node 26, Google Chrome 159, Playwright 1.62.1, FFmpeg, Poppler의 pdftotext와 pdfinfo, Docker, Ollama를 사용했다. 아래 설치 명령은 캐시가 없는 개발 환경용이다. 브라우저 실행은 [silent.mjs](tests/silent.mjs)로만 한다. Phase 1의 구형 스크립트는 음소거 보장이 없으므로 사용하지 않는다. 음성 합성 명령이나 스피커 재생은 필요 없다.

```sh
git branch --show-current
python3.11 -m venv .venv
.venv/bin/python -m pip install -r artifacts/baseline-verification/evidence/freeze.txt ruff
.venv/bin/python -c 'from faster_whisper import WhisperModel; WhisperModel("base", device="cpu", compute_type="int8")'
ln -sf "$(.venv/bin/python -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())')" .venv/bin/ffmpeg
npm install --prefix .venv --no-save --no-audit --no-fund playwright@1.62.1
(cd apps/web && npm ci --no-audit --no-fund && npm run build)
grep -o "https://[^']*task'" apps/web/src/mediapipe/landmarkers.ts | tr -d "'" | while read -r url; do
  curl -fsSL "$url" -o ".venv/$(basename "$url")"
done
curl -fsSL https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js -o .venv/chart.umd.min.js
shasum -a 256 -c artifacts/phase1.1/evidence/inputs.sha256
ollama list
docker compose config --quiet
```

Ollama의 로컬 qwen3:4b가 필요하다. 이번 실행은 이미 설치된 Playwright의 index.mjs를 PLAYWRIGHT_MODULE 환경 변수로 지정했다. 위 위치에 설치하면 기본 경로를 쓸 수 있다. 빌드는 audio 서비스의 생성된 정적 파일을 교체한다. 모델, 언어 설정, 장치와 버전이 달라지면 전사와 숫자가 달라질 수 있다.

## 일회성 DB와 서버

기존 서비스가 쓰지 않는 포트에서만 시작한다. 테스트는 격리된 루프백 PostgreSQL에서 계정 생성과 해시 이전을 수행한다. DB가 준비된 뒤 같은 터미널에서 다음 단계를 실행한다.

```sh
set -e
t=artifacts/phase1.1/tests
export QA_DB_PASSWORD="$(openssl rand -hex 24)"
POSTGRES_PASSWORD="$QA_DB_PASSWORD" docker run --name speakup-phase11-db --rm -d \
  -p 127.0.0.1:38463:5432 --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=speakup -e POSTGRES_PASSWORD -e POSTGRES_DB=speakup postgres:16-alpine
until docker exec speakup-phase11-db pg_isready -U speakup; do sleep 1; done
bash "$t/serve.sh" audio & audio_pid=$!
bash "$t/serve.sh" agg & agg_pid=$!
bash "$t/serve.sh" coach & coach_pid=$!
bash "$t/serve.sh" web & web_pid=$!
```

시작 로그에서 18001·18002·18003과 Vite 15175 기동을 확인한다. 장애 시험은 18101~18104에서 별도 프로세스를 시작한다. 로컬 DB 연결 변수를 실제 사용자 DB로 바꾸지 않는다. 테스트 중 Vite 소스를 편집하면 브라우저가 다시 로드될 수 있다.

## 검증

```sh
.venv/bin/python -m compileall -q services packages "$t"
.venv/bin/ruff check --select F,E9 services packages "$t"
for f in "$t"/*.mjs; do node --check "$f"; done
for name in checks reject grounding_test contract reliability faults; do
  .venv/bin/python -u "$t/$name.py"
done
node "$t/semantic.mjs" fast slow steady empty
for name in voice browser-cases language seek recovery withheld; do
  node "$t/$name.mjs"
done
node "$t/journey.mjs" 1 5
.venv/bin/python "$t/audit.py"
.venv/bin/ffmpeg -nostdin -v error -xerror -i .venv/replay.mp4 -fps_mode passthrough -enc_time_base demux -f null -
pdfinfo .venv/report.pdf
pdftotext -layout .venv/report.pdf - | grep 'AI가 선택한 연습'
git diff --check
```

- audit.py는 커밋된 최종 로그를 다시 검산한다. 새 실행을 검산하려면 원본 로그를 보관하고 새 표준 출력을 evidence/print-journey.log에 저장한다.
- journey의 홀수는 Vite, 짝수는 정적 서버다. 첫 회차는 소켓 중단과 분석 도중 새로고침, 계정 전환을 포함한다. 각 회차에서 개별 근거와 DB, PDF 텍스트를 확인한다. 첫 회차의 예시 파일은 .venv에서 덮어쓴다.
- reliability는 FFmpeg로 합성 영상을 만들고 실제 STT를 실행한다. 시각 신호와 오류 전사는 별도 입력으로 주입한다. grounding_test와 reject는 모의 응답 전용이다. faults는 실서비스와 모의 장애를 결합한다. recovery는 첫 평가 거부 및 저장 장애를 주입한다. withheld는 기존 저장소 진입점에서 짧은 영상의 분석을 시작한다.
- semantic은 고정 음성 조각으로 입력을 제어하고 Whisper·로컬 모델·DOM·무음 TTS 인자를 대조한다. voice는 Chrome의 파일 기반 가상 마이크와 실제 fallback을 통과한다. browser-cases의 합성 인식 이벤트와 모의 응답은 의미 정확도 통계에 포함하지 않는다.
- 종료할 때 이번에 만든 프로세스와 임시 DB만 정리한다. 기존 Ollama와 다른 앱은 유지한다. 테스트가 중간에 멈춘 경우에도 아래 정리를 실행한다.

```sh
kill -TERM "$web_pid" "$audio_pid" "$agg_pid" "$coach_pid"
docker stop speakup-phase11-db
unset QA_DB_PASSWORD
```

## 별도 수동 검증 절차

이번 자동화 범위에 실장치와 가청 출력을 포함하지 않았다. 아래 항목은 사용자에게 대상 장치와 녹화·보관 범위를 설명하고 별도 동의를 받은 검증자가 수행한다.

1. 테스트 전용 프로필에서 스피커를 끄고 TTS를 비활성화한다. 권한 거부 안내를 확인한 뒤 승인된 카메라와 마이크만 선택한다. 권한 철회와 탭 종료 후 OS 사용 표시가 사라지는지 기록한다.
2. 동일한 대본을 느리게, 보통, 빠르게 낭독한다. 수동으로 센 어절과 구간 시간을 기록하고 전사 누락, 필러 후보, 긴 공백의 실제 위치를 비교한다. 얼굴을 가리거나 카메라를 끈 조건에서 미측정 항목의 평가가 없는지 확인한다.
3. 브라우저 음성 인식의 외부 전송 가능성에 별도 동의가 있을 때만 실제 Web Speech와 로컬 fallback을 나눠 같은 질문을 확인한다. 인식문, 의도, 측정값, 답변과 화면을 각각 기록한다.
4. 가청 TTS 검증에 별도 동의가 있을 때만 물리적으로 스피커를 차단하고 헤드폰을 출력 장치로 지정한다. 최소 음량에서 발화 시작·종료·취소와 문장 일치를 수동 확인한다. 출력 경로를 보장할 수 없으면 수행하지 않는다.
5. 장시간 녹화, 브라우저 저장공간 부족, OS 인쇄 대화상자에서 PDF 저장을 별도 확인한다. 내보낸 파일은 시험 프로필에서만 검토한다. 동의한 보존 범위에 따라 시험 자료를 관리한다.
