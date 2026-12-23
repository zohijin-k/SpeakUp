"""Checks that this computer can run and analyse SpeakUp, before and after the services start.

Called by speakup.sh. Needs only the Python standard library, so it also works when .venv is missing.
It never installs, downloads, starts or changes anything, and never prints the value of a key.

  doctor.py check --mode host|docker --ports 8000,8001      before a start
  doctor.py ready http://127.0.0.1:8000                     what a learner can do right now
  doctor.py whisper base                                    local folder of a Whisper model
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

root = Path(__file__).resolve().parents[3]
again = "bash artifacts/phase6/run/speakup.sh doctor"
# Sizes of the model.bin files pinned since Phase 4.1.
WHISPER = {"base": (145217532, "145MB"), "small": (483546902, "484MB"), "medium": (1527906378, "1.5GB")}
MODULES = "fastapi uvicorn faster_whisper librosa soundfile psycopg httpx websockets openai multipart yaml"
PIP = (".venv/bin/pip install -r services/audio-pipeline/requirements.txt "
       "-r services/coach/requirements.txt -r services/aggregator/requirements.txt")
failed = warned = 0


def ok(name, detail=""):
    print(f"  [정상] {name}" + (f" · {detail}" if detail else ""))


def warn(name, detail):
    global warned
    warned += 1
    print(f"  [주의] {name} · {detail}")


def fail(name, role, cause, fix):
    global failed
    failed += 1
    print(f"  [필요] {name}\n         역할: {role}\n         원인: {cause}\n         해결: {fix}\n         재검사: {again}")


def out(*command, timeout=20):
    try:
        r = subprocess.run(command, capture_output=True, text=True, timeout=timeout, cwd=root)
        return r.returncode, (r.stdout + r.stderr).strip()
    except (OSError, subprocess.TimeoutExpired) as error:
        return 127, type(error).__name__


def get(url, timeout=5):
    # No proxy: every address here is this computer.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(url, timeout=timeout) as r:
        return json.loads(r.read())


def whisper_dir(name):
    """Local folder of a Whisper model, or None. Nothing is fetched."""
    hub = Path(os.environ.get("HF_HOME") or Path.home() / ".cache/huggingface") / "hub"
    options = [root / ".venv/q51" / name]
    options += sorted((hub / f"models--Systran--faster-whisper-{name}" / "snapshots").glob("*"))
    return next((p for p in options if (p / "model.bin").exists()), None)


def check_ollama(a):
    # TOEIC uses local Whisper. Keep the normal CLI and container checks strict.
    def ollama_issue(name, role, cause, fix):
        if os.getenv("SPEAKUP_DESKTOP") == "1" and a.mode == "host":
            warn(name, f"토익스피킹은 이용 가능합니다. {role}에 필요합니다. {cause}. {fix}")
        else:
            fail(name, role, cause, fix)

    # Ollama as seen from this computer. After a start, "ready" asks again from inside the services.
    try:
        names = [m["name"] for m in get(a.ollama + "/api/tags")["models"]]
    except (OSError, ValueError, KeyError):
        ollama_issue("Ollama", "오픽 과제 판단과 말하기 코칭", f"{a.ollama} 에서 응답이 없습니다(꺼져 있거나 주소가 다름)",
             "Ollama 앱을 켜거나 'ollama serve' 를 실행하세요. 없으면 https://ollama.com")
    else:
        if not any(name in ("bge-m3", "bge-m3:latest") for name in names):
            warn("AI 면접", "질문과 답변의 관련성 검사를 생략합니다. 선택 설치는 ollama pull bge-m3")
        sizes = {"qwen3:4b": " (약 2.5GB 내려받음)", "gemma3:4b": " (약 3.3GB 내려받음)"}
        for model, role in ((a.review, "오픽 과제 판단"), (a.coach, "말하기 코칭과 리포트")):
            if model in names or model + ":latest" in names:
                ok("Ollama 모델", f"{model} ({role})")
            else:
                ollama_issue(f"Ollama 모델 {model}", role, "설치되지 않았습니다. 이대로는 분석 요청이 404로 실패합니다",
                     f"ollama pull {model}{sizes.get(model, '')}")


def check(a):
    code, text = out("docker", "version", "--format", "{{.Server.Version}}")
    docker = not code
    if code:
        fail("Docker", "계정과 기록을 담는 PostgreSQL" + (" 및 모든 서비스" if a.mode == "docker" else ""),
             "설치되지 않았거나 Docker Desktop이 꺼져 있습니다", "Docker Desktop을 켜세요. 없으면 https://docs.docker.com/get-docker/")
    else:
        code, compose = out("docker", "compose", "version", "--short")
        if code:
            fail("Docker Compose", "서비스를 함께 시작합니다", "compose 명령이 없습니다", "Docker Desktop을 업데이트하세요")
        else:
            ok("Docker", f"{text}, Compose {compose}")

    python = root / ".venv/bin/python"
    if a.mode == "host":
        code, text = out(str(python), "-c", "import sys; print('%d.%d.%d' % sys.version_info[:3])")
        if code or tuple(map(int, text.split(".")[:2])) < (3, 11):
            fail("Python 가상 환경(.venv)", "분석 서비스를 실행합니다", "없거나 3.11보다 낮습니다",
                 f"python3.11 -m venv .venv && {PIP} (약 1GB, 이 폴더 안에만 설치)")
        else:
            probe = f"import importlib.util as u; print(' '.join(m for m in '{MODULES}'.split() if not u.find_spec(m)))"
            missing = out(str(python), "-c", probe)[1]
            if missing:
                fail("Python 패키지", "음성 인식과 API", "설치되지 않음: " + missing, PIP)
            else:
                ok("Python, faster-whisper", text)
        ffmpeg = root / ".venv/bin/ffmpeg"
        code, text = out(str(ffmpeg) if ffmpeg.exists() else "ffmpeg", "-version")
        if code:
            fail("FFmpeg", "녹음을 음성 인식용 파일로 바꿉니다", "실행할 수 없습니다", "brew install ffmpeg")
        else:
            ok("FFmpeg", text.split()[2])

    # Node is needed only to build the pages.
    built = root / "services/audio-pipeline/app/static/index.html"
    web = root / "apps/web"
    sources = [p for d in ("src", "public") for p in (web / d).rglob("*") if p.is_file()]
    sources += [*web.glob("*.html"), web / "vite.config.ts"]
    code, text = out("node", "--version")
    version = (0, 0) if code else tuple(map(int, re.findall(r"\d+", text)[:2]))
    if built.exists() and all(p.stat().st_mtime <= built.stat().st_mtime for p in sources):
        ok("웹 화면 빌드", "최신")
    elif version < (22, 12):
        fail("Node.js 22.12 이상", "웹 화면을 빌드합니다", "없거나 버전이 낮습니다", "https://nodejs.org 에서 설치하세요")
    elif not (web / "node_modules").is_dir():
        fail("웹 의존성", "웹 화면을 빌드합니다", "apps/web/node_modules 가 없습니다", "(cd apps/web && npm ci)")
    else:
        ok("웹 화면 빌드", f"시작할 때 자동으로 빌드합니다(Node {text})")

    check_ollama(a)

    folder = whisper_dir(a.whisper)
    if a.whisper not in WHISPER:
        fail("Whisper 모델 이름", "음성을 글로 옮깁니다", f"'{a.whisper}' 는 지원하지 않습니다",
             "SPEAKUP_WHISPER 를 base, small, medium 중 하나로 정하세요")
    elif not folder:
        fail(f"Whisper {a.whisper}", "음성을 글로 옮깁니다", "이 컴퓨터에 모델 파일이 없습니다",
             f".venv/bin/python -c \"from faster_whisper import download_model as d; d('{a.whisper}', "
             f"output_dir='.venv/q51/{a.whisper}')\" ({WHISPER[a.whisper][1]} 내려받음)")
    elif (folder / "model.bin").stat().st_size != WHISPER[a.whisper][0]:
        fail(f"Whisper {a.whisper}", "음성을 글로 옮깁니다", "모델 파일의 크기가 다릅니다(내려받다 끊겼을 수 있음)",
             f"이 폴더의 모델을 다시 내려받으세요: {folder}")
    else:
        ok("Whisper 모델", f"{a.whisper}, 로컬 파일 사용(내려받지 않음)")

    free = shutil.disk_usage(root).free / 1e9
    need = 6 if a.mode == "docker" else 2
    if free < 1:
        fail("저장 공간", "녹음 분석용 임시 파일과 데이터베이스", f"{free:.1f}GB 남음", "1GB 이상 비우세요")
    elif free < need:
        warn("저장 공간", f"{free:.1f}GB 남음. {need}GB 이상을 권합니다")
    else:
        ok("저장 공간", f"{free:.0f}GB 남음")
    if a.mode == "docker" and docker:
        memory = int(out("docker", "info", "--format", "{{.MemTotal}}")[1]) / 2**30
        want = 4 if a.whisper == "medium" else 2.5
        (ok if memory >= want else warn)("Docker 메모리", f"{memory:.1f}GiB 할당. Whisper {a.whisper} 에는 {want}GiB 이상을 권합니다")

    for port in [] if a.owned else a.ports.split(","):
        code, text = out("lsof", "-nP", f"-iTCP:{port}", "-sTCP:LISTEN", "-Fpc")
        if not code and text:
            pid, name = (re.search(rf"^{k}(.+)$", text, re.M)[1] for k in "pc")
            fail(f"포트 {port}", "SpeakUp 주소", f"다른 프로그램이 쓰고 있습니다: {name} (PID {pid})",
                 "그 프로그램을 끄세요. com.docke 라면 'docker ps' 로 어떤 컨테이너인지 확인하세요")

    database = os.environ.get("DOCTOR_DB")
    if docker and database:
        if out("lsof", "-nP", "-iTCP:5432", "-sTCP:LISTEN")[0]:
            ok("PostgreSQL", "꺼져 있음. 시작할 때 기존 볼륨으로 켭니다")
        elif python.exists():
            code, text = out(str(python), "-c", "import os, psycopg; psycopg.connect(os.environ['DOCTOR_DB'], connect_timeout=5).close()")
            if code:
                fail("PostgreSQL 연결", "계정, 말하기 코칭 기록", text.splitlines()[-1].replace(database, "(주소)")[:200],
                     "5432 포트가 SpeakUp 데이터베이스인지, .env 의 POSTGRES_* 값이 처음 만들 때와 같은지 확인하세요")
            else:
                ok("PostgreSQL", "연결됨")

    # speakup.sh sets its own local values. These matter when 'docker compose up' is used directly.
    env = root / ".env"
    if env.exists():
        lines = [x for x in env.read_text().splitlines() if "=" in x and not x.lstrip().startswith("#")]
        values = {k.strip(): v.strip() for k, v in (x.split("=", 1) for x in lines)}
        for key, wanted in (("LLM_PROVIDER", "ollama"), ("STT_PROVIDER", "local")):
            if values.get(key, wanted) != wanted:
                warn(".env", f"{key} 가 {wanted} 가 아닙니다. 이 스크립트는 로컬 모델만 쓰므로 무시합니다")
        if re.search(r"127\.0\.0\.1|localhost", values.get("OLLAMA_BASE_URL", "")):
            warn(".env", "OLLAMA_BASE_URL 이 127.0.0.1 입니다. 'docker compose up' 을 직접 쓰면 컨테이너가 Ollama에 닿지 못합니다")
    print(f"  결과: 필요한 조치 {failed}건, 주의 {warned}건")
    return 1 if failed else 0


def ready(url):
    """Feature by feature, can an answer be analysed now? Exit 0 all, 3 some, 1 no answer."""
    try:
        state = get(url + "/api/health/ready", 25)
    except (OSError, ValueError):
        print("  서버가 준비 상태를 알려 주지 않습니다.")
        return 1
    reasons = {"unreachable": "연결할 수 없음", "model missing": "모델이 설치되지 않음", "key missing": "API 키 없음"}
    names = {"database": "PostgreSQL", "ffmpeg": "FFmpeg", "review": "Ollama", "aggregator": "집계 서비스", "coach": "코치"}
    features = {
        "account": ("계정과 기록", ["database"]),
        "toeic": ("토익스피킹 분석", ["database", "ffmpeg"]),
        "opic": ("오픽 분석", ["database", "ffmpeg", "review"]),
        "practice": ("말하기 코칭", ["database", "ffmpeg", "aggregator", "coach"]),
    }
    for key, (label, needs) in features.items():
        if state["can"][key]:
            print(f"  [가능] {label}")
            continue
        bad = [(n, state[n]) for n in needs if not state[n].get("ok")]
        print(f"  [불가] {label} · " + ", ".join(
            f"{names[n]} {reasons.get(s.get('reason'), s.get('reason') or '오류')}" + (f" ({s['model']})" if s.get("model") else "")
            for n, s in bad))
    korean = state["stt"].get("korean", state["stt"]["model"])
    print(f"  모델: Whisper {state['stt']['model']}{'' if korean == state['stt']['model'] else f' (한국어 분석 {korean})'} · 오픽 {state['review']['model']} · 코치 {state['coach'].get('model', '확인 불가')}")
    return 0 if state["ready"] else 3


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("action", choices=["check", "ready", "whisper"])
    p.add_argument("target", nargs="?")
    p.add_argument("--mode", choices=["host", "docker"], default="host")
    p.add_argument("--ports", default="8000")
    p.add_argument("--owned", action="store_true", help="the ports belong to a running SpeakUp")
    p.add_argument("--ollama", default="http://127.0.0.1:11434")
    p.add_argument("--review", default="qwen3:4b")
    p.add_argument("--coach", default="qwen3:4b")
    p.add_argument("--whisper", default="base")
    a = p.parse_args()
    if a.action == "whisper":
        print(whisper_dir(a.target) or "")
    else:
        sys.exit(ready(a.target) if a.action == "ready" else check(a))
