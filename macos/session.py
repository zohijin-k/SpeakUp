"""Manage the local SpeakUp learning session. No network control port."""
from __future__ import annotations

import fcntl
import http.client
import json
import os
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
STATE = Path.home() / "SpeakUp-private/phase6/run"
RUNNER = ROOT / "artifacts/phase6.1/run/speakup.sh"
DB = "presentation-coach-postgres"
PORTS = {"web": 8000, "agg": 8001, "coach": 8002, "desk": 8090}
URL = "http://127.0.0.1:8000"


class Problem(Exception):
    pass


def output(*args, timeout=12):
    return subprocess.run(args, capture_output=True, text=True, timeout=timeout).stdout.strip()


def same_process(pid, birth):
    result = subprocess.run(["/bin/ps", "-p", pid, "-o", "lstart="], capture_output=True, text=True, timeout=12)
    if result.returncode == 1 and not result.stdout.strip() and not result.stderr.strip():
        return False
    if result.returncode or not result.stdout.strip():
        raise Problem("SpeakUp 프로세스 상태를 확인할 수 없어요.")
    return " ".join(result.stdout.split()) == birth


def managed(name):
    """Require the same birth stamp and command as the learner CLI."""
    file = STATE / (name + ".pid")
    if not file.is_file():
        return False
    lines = file.read_text().splitlines()
    if len(lines) != 2 or not lines[0].isdigit() or int(lines[0]) < 2:
        raise Problem("실행 기록이 올바르지 않아요. 서버 상태를 확인해 주세요.")
    pid, birth = lines
    if not same_process(pid, birth):
        return False
    command = output("/bin/ps", "-ww", "-p", pid, "-o", "command=")
    # The Dock launcher can start a venv through a symlink. ps keeps its
    # original spelling even after the project is moved. Verify the same file.
    args = command.split()
    port = str(PORTS[name])
    if name == "desk":
        owned = any(arg.endswith("artifacts/phase6/tools/desk.py") for arg in args[:2])
    else:
        target = ROOT / ".venv/bin/uvicorn"
        owned = any(Path(arg).is_absolute() and Path(arg).resolve() == target.resolve()
                    for arg in args[:2] if arg.endswith("/uvicorn"))
    if not owned or ("--port", port) not in zip(args, args[1:]):
        raise Problem("다른 프로그램의 실행 기록이 있어요. 기존 프로세스를 유지했어요.")
    return pid, birth


def request(path):
    connection = http.client.HTTPConnection("127.0.0.1", 8000, timeout=20)
    try:
        connection.request("GET", path)
        response = connection.getresponse()
        if response.status != 200:
            raise Problem("학습 서버가 응답하지 않아요. 잠시 후 다시 시도해 주세요.")
        return response.read(65536)
    finally:
        connection.close()


def ready():
    if not managed("web"):
        raise Problem("SpeakUp 서버가 꺼져 있어요. 다시 시작해 주세요.")
    if output("/usr/sbin/lsof", "-nP", "-iTCP:8000", "-sTCP:LISTEN", "-t") != (STATE / "web.pid").read_text().splitlines()[0]:
        raise Problem("8000번 포트에서 SpeakUp 서버를 확인할 수 없어요.")
    data = json.loads(request("/api/health/ready"))
    if data.get("can", {}).get("toeic") is not True:
        raise Problem("음성 분석 준비가 필요해요. PostgreSQL과 FFmpeg를 확인해 주세요.")
    if b'id="toeic"' not in request("/toeic.html"):
        raise Problem("토익스피킹 화면을 찾을 수 없어요. 웹 빌드를 확인해 주세요.")


def db_info():
    # Read only labels, volume identity and state, never credentials.
    query = ('{{index .Config.Labels "com.docker.compose.project"}} '
             '{{index .Config.Labels "com.docker.compose.service"}} '
             '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}} '
             '{{.State.Status}} {{.Id}}')
    info = output("docker", "inspect", "--format", query, DB).split()
    if not info:
        return None
    if len(info) != 5 or info[:3] != [ROOT.name.lower(), "postgres", ROOT.name.lower() + "_postgres-data"]:
        raise Problem("다른 데이터베이스가 연결돼 있어 서버 상태를 변경하지 않았어요.")
    return info[3], info[4]


def docker_ready():
    if not output("docker", "version", "--format", "{{.Server.Version}}"):
        subprocess.run(["/usr/bin/open", "-gj", "-a", "Docker"], check=True, timeout=10)
        for _ in range(45):
            time.sleep(2)
            if output("docker", "version", "--format", "{{.Server.Version}}"):
                break
        else:
            raise Problem("Docker Desktop이 시작되지 않았어요. Docker를 확인한 뒤 다시 시도해 주세요.")
    db = db_info()
    if db and db[0] == "running":
        return
    if output("/usr/sbin/lsof", "-nP", "-iTCP:5432", "-sTCP:LISTEN", "-t"):
        raise Problem("5432번 포트를 다른 앱이 사용 중이에요. 기존 앱은 그대로 두었어요.")
    if db:
        subprocess.run(["docker", "start", db[1]], check=True, timeout=45)
        for _ in range(30):
            if output("docker", "inspect", "--format", "{{.State.Health.Status}}", db[1]) == "healthy":
                return
            time.sleep(1)
        raise Problem("학습 기록용 데이터베이스가 준비되지 않았어요.")


def run_cli(action):
    # The normal command and the Dock app deliberately share the same
    # PostgreSQL volume, Chrome origin, Whisper cache and process ledger.
    with (STATE / "launcher.log").open("w") as log:
        result = subprocess.run(["/bin/bash", str(RUNNER), action, "learn", "host"],
                                cwd=ROOT, stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL)
    if result.returncode:
        raise Problem("서버를 " + ("시작" if action == "start" else "종료") + "하지 못했어요. 실행 기록을 확인해 주세요.")


def forget_inactive(path):
    try:
        path.unlink(missing_ok=True)
    except PermissionError:
        # A dead PID or host marker cannot keep the server running. Preserve
        # the diagnostic rather than treating this as a failed shutdown.
        print(f"SpeakUp 종료 후 실행 기록 정리 권한 없음 ({path.name})", file=sys.stderr)


def stop_host(active):
    # Keep the verified identities even if the CLI removes a PID file before
    # reporting a cleanup error. A missing file alone never proves a shutdown.
    problem = None
    if active:
        try:
            run_cli("stop")
        except Problem as error:
            problem = error
    if any(same_process(*identity) for identity in active.values()):
        raise problem or Problem("일부 서비스가 아직 실행 중이에요.")
    if (STATE / "lock").exists() or any(managed(name) for name in PORTS):
        raise Problem("다른 실행 작업이 감지되어 데이터베이스를 유지했어요.")
    mode = STATE / "mode"
    if mode.exists() and mode.read_text().strip() != "host":
        raise Problem("실행 방식이 바뀌어 데이터베이스를 유지했어요.")
    # An interrupted CLI can leave a dead coach.pid and host marker. Only
    # reconcile the known local metadata, never logs, recordings or DB data.
    for name in PORTS:
        path = STATE / (name + ".pid")
        if path.is_file() and not managed(name):
            forget_inactive(path)
    if mode.exists():
        forget_inactive(mode)


def session(action):
    mode = STATE / "mode"
    if mode.exists() and mode.read_text().strip() != "host":
        raise Problem("Docker 전용 실행이 감지됐어요. 기존 서비스를 유지했어요.")
    if (STATE / "lock").exists():
        owner = (STATE / "lock").read_text().strip()
        if owner.isdigit() and output("/bin/ps", "-p", owner, "-o", "pid="):
            raise Problem("다른 창에서 서버를 시작하고 있어요. 잠시 후 다시 시도해 주세요.")
    active = {name: identity for name in PORTS if (identity := managed(name))}
    if action == "start":
        if "web" not in active:
            if active:
                raise Problem("일부 서버만 실행 중이에요. SpeakUp을 종료한 뒤 다시 열어 주세요.")
            docker_ready()
            run_cli("start")
        ready()
    elif action == "stop":
        stop_host(active)
        # Keep Docker Desktop, other apps, and shared databases running.
        db = db_info()
        if db and db[0] == "running":
            clients = output("docker", "exec", db[1], "psql", "-U", "speakup", "-d", "speakup",
                             "-Atc", "SELECT count(*) FROM pg_stat_activity WHERE backend_type='client backend' AND pid<>pg_backend_pid()")
            if clients == "0":
                subprocess.run(["docker", "stop", "--time", "25", db[1]], capture_output=True, check=True, timeout=40)
    elif action == "status":
        ready()


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in {"start", "stop", "status"}:
        sys.exit(2)
    os.umask(0o077)
    os.environ.update(SPEAKUP_DESKTOP="1", NO_PROXY="127.0.0.1,localhost", LC_ALL="en_US.UTF-8")
    try:
        STATE.mkdir(mode=0o700, parents=True, exist_ok=True)
        with (STATE / ".dock.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            session(sys.argv[1])
    except Problem as error:
        sys.exit(str(error))
    except BlockingIOError:
        sys.exit("SpeakUp이 이미 작업 중이에요. 잠시 후 다시 시도해 주세요.")
    except (OSError, subprocess.SubprocessError, http.client.HTTPException, ValueError):
        sys.exit("서버 상태를 확인할 수 없어요. Docker와 실행 기록을 확인해 주세요.")
