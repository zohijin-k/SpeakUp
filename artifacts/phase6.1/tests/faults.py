"""Fault injection against real services. Development check: synthetic speech, throwaway database.

Starts the check profile with Ollama behind ollama_proxy.py, plus a second audio service
(faulty_server.py, port 28010) whose database goes through a relay that can be cut. Real FFmpeg,
Whisper, PostgreSQL and Ollama do the work; only the named fault is injected.

  .venv/bin/python artifacts/phase6.1/tests/faults.py [case ...]     cases: model stt db service
"""
import http.cookiejar
import json
import os
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

run = Path(".venv/phase6-check/run")
temp = Path(".venv/p61-temp").resolve()
temp.mkdir(exist_ok=True)
subprocess.run(["find", str(temp), "-mindepth", "1", "-delete"], check=True)  # left by an earlier forced stop
flag = Path(".venv/p61-fault").resolve()
rows = {r["id"]: r for r in map(json.loads, Path("artifacts/phase5.1/evidence/final-after.jsonl").read_text().splitlines())}
base = "http://127.0.0.1:28010"
failed = 0
children = []


def check(ok, label, *detail):
    global failed
    failed += not ok
    print("PASS" if ok else "FAIL", label, *detail, flush=True)


def spawn(*command, log, env=None):
    p = subprocess.Popen(command, env=env, stdout=open(f".venv/p61-{log}.log", "w"), stderr=subprocess.STDOUT)
    children.append(p)
    return p


def wait(url, want=True, seconds=60):
    for _ in range(seconds * 5):
        try:
            urllib.request.urlopen(url, timeout=3).read()
            return True
        except (OSError, urllib.error.URLError):
            time.sleep(0.2)
    raise SystemExit("not up: " + url)


def proxy_up():
    p = spawn(sys.executable, "artifacts/phase6.1/tests/ollama_proxy.py", "21434", log="proxy")
    wait("http://127.0.0.1:21434/__fault")
    return p


def fault(name=None):
    return json.loads(urllib.request.urlopen("http://127.0.0.1:21434/__fault" + (f"?set={name}" if name else "")).read())


class Relay(threading.Thread):
    """127.0.0.1:28433 -> the check database. mode: pass | refuse | hang"""

    def __init__(self):
        super().__init__(daemon=True)
        self.mode, self.open, self.server = "pass", [], None
        self.listen()

    def listen(self):
        self.server = socket.create_server(("127.0.0.1", 28433), reuse_port=False)

    def set(self, mode):
        self.mode = mode
        for s in self.open:
            try:
                s.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
        self.open.clear()
        if mode == "refuse":
            try:
                self.server.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            self.server.close()
        elif self.server.fileno() < 0:
            self.listen()

    def run(self):
        while True:
            try:
                client, _ = self.server.accept()
            except OSError:
                time.sleep(0.1)
                continue
            self.open.append(client)
            if self.mode == "hang":
                continue  # accepted, never answered
            up = socket.create_connection(("127.0.0.1", 28432))
            self.open.append(up)
            for a, b in ((client, up), (up, client)):
                threading.Thread(target=self.copy, args=(a, b), daemon=True).start()

    @staticmethod
    def copy(a, b):
        try:
            while chunk := a.recv(65536):
                b.sendall(chunk)
        except OSError:
            pass
        for s in (a, b):
            try:
                s.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass


jar = http.cookiejar.CookieJar()


def call(path, body=None, kind="application/json", timeout=200):
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    if isinstance(body, dict):
        body = json.dumps(body).encode()
    try:
        r = opener.open(urllib.request.Request(base + path, body, {"Content-Type": kind} if body is not None else {}), timeout=timeout)
        return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, raw.decode()[:100]
    except (OSError, urllib.error.URLError) as e:
        return 0, type(e).__name__


def upload(path, fields, blob=None):
    b = uuid.uuid4().hex
    body = "".join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n' for k, v in fields.items()).encode()
    if blob:
        body += f'--{b}\r\nContent-Disposition: form-data; name="audio"; filename="a.webm"\r\nContent-Type: audio/webm\r\n\r\n'.encode() + blob + b"\r\n"
    return call(path, body + f"--{b}--\r\n".encode(), f"multipart/form-data; boundary={b}")


def english(rid):
    return upload("/api/english", {"question": rows[rid]["q"], "owner": uid}, Path(f"artifacts/phase5.1/evidence/final/{rid}.webm").read_bytes())


def practice():
    """One free-practice take up to the stored quantitative report."""
    sid = call("/api/sessions", {"title": "fault", "scenario": "presentation"})[1]["session"]["id"]
    key = dict(session_id=sid, attempt=uuid.uuid4().hex)
    assert call("/session/start", {**key, "mode": "voice", "scenario": "presentation", "focus_goals": []})[0] == 200
    status, heard = upload("/analyze", {**key, "language": "ko"}, take)
    assert status == 200, (status, heard)
    status, rules = call("/session/end", {**key, "stt_segments": heard["stt_segments"], "prosody_frames": heard["prosody_frames"], "prepare": True})
    assert rules["ai_status"] == "pending"
    return key, heard, rules


def measured(report):
    return {k: report[k] for k in ("accuracy_overall", "accuracy_per_axis", "quality_buckets", "score_timeline", "subtitle_segments")}


def tail(log, text):
    lines = [x.strip() for x in Path(log).read_text().splitlines() if text in x]
    return lines[-1] if lines else None


def model_fault(name, act, undo, ready_reason=None):
    key, heard, rules = practice()
    act()
    if ready_reason:
        state = call("/api/health/ready")[1]
        check(state["can"]["opic"] is False and state["can"]["toeic"] is True and state["review"]["reason"] == ready_reason,
              f"{name}: readiness says OPIc no, TOEIC yes", state["review"]["reason"])
    t = time.time()
    with ThreadPoolExecutor(3) as pool:
        a, b, c = pool.submit(english, "o01"), pool.submit(call, "/session/end", key), pool.submit(english, "t20")
        (s1, o), (s2, p), (s3, toeic) = a.result(), b.result(), c.result()
    check(s1 == 200 and o["text"] == rows["o01"]["auto"]["text"] and o["task"]["status"] == "failed" and not o["task"]["evidence"],
          f"{name}: OPIc keeps transcript and measurements, task marked failed, no evidence invented", o["task"]["status"] if s1 == 200 else o)
    check(s2 == 200 and p["ai_status"] == "failed" and not p["report"]["overall_summary"] and measured(p["report"]) == measured(rules["report"]),
          f"{name}: free practice keeps the measured report, AI part failed", p.get("reason"), f"{time.time() - t:.0f}s")
    check(s3 == 200 and toeic["task"]["status"] == rows["t20"]["auto"]["task"]["status"], f"{name}: TOEIC unaffected")
    print("     log:", tail(".venv/p61-web.log", "[review]"), "|", tail(run / "coach.log", "inference failure"), flush=True)
    undo()
    s, o = english("o01")
    check(s == 200 and o["task"]["status"] == "complete" and all(q in o["text"] for q in o["task"]["evidence"].values()), f"{name}: OPIc retry after recovery", o["task"]["status"])
    s, p = call("/session/end", {**key, "retry": True})
    check(s == 200 and p["ai_status"] == "complete" and measured(p["report"]) == measured(rules["report"]), f"{name}: free-practice retry, same measurements", p["ai_status"])


def web_up(log="web"):
    p = spawn(sys.executable, "artifacts/phase6.1/tests/faulty_server.py", "28010", log=log, env=env)
    wait(base + "/api/health/db")
    return p


def case_model():
    global proxy
    for name, reason in (("drop", "unreachable"), ("missing", "model missing"), ("garbage", None), ("wrong", None), ("cut", None), ("slow", None)):
        model_fault(name, lambda: fault(name), lambda: fault("pass"), reason)

    def kill():
        proxy.terminate()
        proxy.wait()

    def again():
        global proxy
        proxy = proxy_up()
    model_fault("Ollama stopped and started again", kill, again, "unreachable")


def case_stt():
    sid = call("/api/sessions", {"title": "stt", "scenario": "presentation"})[1]["session"]["id"]
    key = dict(session_id=sid, attempt="a1", language="ko")
    call("/session/start", {"session_id": sid, "attempt": "a1", "mode": "voice", "scenario": "presentation", "focus_goals": []})
    flag.write_text("oom")
    s, o = english("o01")
    check(s >= 500, "STT out of memory: exam answer is an error, not a result", s, o)
    s, o = upload("/analyze", key, take)
    check(s == 502 and o["stage"] == "stt", "STT out of memory: free practice names the stage", s, o)
    flag.write_text("")
    s, o = upload("/analyze", key)
    check(s == 200 and bool(o["full_transcript"]), "STT recovered: retry without sending the recording again", s)
    s, o = english("o01")
    check(s == 200 and o["task"]["status"] == "complete", "STT recovered: exam answer analysed", o["task"]["status"])
    t = time.time()
    with ThreadPoolExecutor(3) as pool:
        same = list(pool.map(lambda _: upload("/analyze", {**key, "attempt": "a2"}, take), range(3)))
    check(all(s == 200 for s, _ in same) and len({o["elapsed_s"] for _, o in same}) == 1, "three identical requests at once: one transcription, one result", f"{time.time() - t:.1f}s")
    k, heard, rules = practice()
    before = fault()["chats"]
    with ThreadPoolExecutor(3) as pool:
        same = list(pool.map(lambda _: call("/session/end", k), range(3)))
    check({p["ai_status"] for _, p in same} == {"complete"} and fault()["chats"] - before == 1, "three report requests at once: one model call", fault()["chats"] - before)
    s, o = upload("/api/english", {"question": rows["o01"]["q"], "owner": uid}, b"not a recording")
    check(s == 422, "damaged recording is refused", s, o)
    left = [p.name for p in temp.rglob("*") if p.suffix in (".webm", ".wav") or p.name == "recording"]
    check(not left, "no temporary recording left behind", left)


def case_db():
    for mode in ("refuse", "hang"):
        relay.set(mode)
        for label, path, send in (("session check", "/api/auth/me", lambda: call("/api/auth/me", timeout=30)), ("exam answer", "/api/english", lambda: english("t20"))):
            t = time.time()
            s, o = send()
            check(s in (500, 503) and time.time() - t < 15, f"database {mode}: {label} ends with an error, not a sign-out or a hang", s, o, f"{time.time() - t:.1f}s")
            if mode == "hang" and s == 0:
                break
        s, o = call("/api/health/ready", timeout=30)
        check(s == 200 and o["database"]["ok"] is False, f"database {mode}: readiness names it", o if s != 200 else o["database"])
        relay.set("pass")
        check(call("/api/auth/me")[0] == 200, f"database {mode}: same login works again afterwards")
        s, o = english("t20")
        check(s == 200, f"database {mode}: exam answer analysed on retry", s)


def case_service():
    global web
    # The audio service dies in the middle of an analysis and comes back.
    key, heard, rules = practice()
    flag.write_text("slow")
    with ThreadPoolExecutor(1) as pool:
        job = pool.submit(english, "o01")
        time.sleep(3)
        web.send_signal(signal.SIGKILL)
        web.wait()
        s, o = job.result()
    check(s == 0, "audio service killed during an analysis: the request fails at once", o)
    flag.write_text("")
    web = web_up("web2")
    check(call("/api/auth/me")[0] == 200, "audio service back: still signed in")
    s, o = english("o01")
    check(s == 200 and o["task"]["status"] == "complete", "audio service back: same recording analysed", o["task"]["status"])
    s, o = upload("/analyze", {**key, "language": "ko"})
    check(s == 410, "audio service back: asks for the recording again (kept by the browser)", s, o)
    # The aggregator holds running attempts in memory.
    restart_agg()
    s, o = call("/session/end", {**key, "stt_segments": heard["stt_segments"], "prosody_frames": heard["prosody_frames"]})
    check(s == 409, "aggregator restarted: the running attempt is gone", s, o)
    call("/session/start", {**key, "mode": "voice", "scenario": "presentation", "focus_goals": []})
    s, o = call("/session/end", {**key, "stt_segments": heard["stt_segments"], "prosody_frames": heard["prosody_frames"]})
    check(s == 200 and o["ai_status"] == "complete" and measured(o["report"]) == measured(rules["report"]), "attempt opened again with the transcript the browser kept: same measurements", s)


def restart_agg(start_only=False):
    global agg
    if not start_only:
        old = agg.pid if agg else int((run / "agg.pid").read_text().split("\n")[0])
        os.kill(old, signal.SIGTERM)
        time.sleep(1.5)
    agg = subprocess.Popen([sys.executable, "-m", "uvicorn", "app.main:app", "--port", "28001"], cwd="services/aggregator",
                           env={**env, "AUDIO_URL": "http://127.0.0.1:28000"}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    children.append(agg)
    wait("http://127.0.0.1:28001/healthz")


def case_serve():
    """Holds the stack for recovery.mjs. GET 127.0.0.1:21435/<command> until /quit."""
    from http.server import BaseHTTPRequestHandler, HTTPServer
    done = threading.Event()

    class Control(BaseHTTPRequestHandler):
        def do_GET(self):
            global web
            what, _, value = self.path.strip("/").partition("/")
            if what == "web" and value == "kill":
                web.send_signal(signal.SIGKILL)
                web.wait()
            elif what == "web":
                web = web_up("web3")
            elif what == "agg":
                restart_agg()
            elif what == "db":
                relay.set(value)
            elif what == "stt":
                flag.write_text(value.replace("ok", ""))
            elif what == "ollama":
                fault(value)
            elif what == "quit":
                done.set()
            self.send_response(200)
            self.end_headers()

        def log_message(self, *args):
            pass
    server = HTTPServer(("127.0.0.1", 21435), Control)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    print("serving", flush=True)
    done.wait()


agg = None
script = ["bash", "artifacts/phase6/run/speakup.sh"]
flag.write_text("")
proxy = proxy_up()
try:
    subprocess.run([*script, "start", "check", "host"], env={**os.environ, "SPEAKUP_OLLAMA": "http://127.0.0.1:21434"}, check=True, stdout=subprocess.DEVNULL)
    relay = Relay()
    relay.start()
    root = os.getcwd()
    env = {**os.environ, "PATH": root + "/.venv/bin:" + os.environ["PATH"], "PYTHONPATH": root, "HF_HUB_OFFLINE": "1", "NUMBA_CACHE_DIR": root + "/.venv/numba",
           "STT_PROVIDER": "local", "WHISPER_MODEL": "base", "LLM_PROVIDER": "ollama", "OLLAMA_MODEL": "qwen3:4b", "OLLAMA_BASE_URL": "http://127.0.0.1:21434/v1",
           "DATABASE_URL": (run / "db.url").read_text().replace(":28432/", ":28433/"), "AGGREGATOR_URL": "http://127.0.0.1:28001",
           "COACH_URL": "http://127.0.0.1:28002", "FAULT_FILE": str(flag), "TMPDIR": str(temp), "PYTHONUNBUFFERED": "1"}
    web = web_up()
    take = Path(".venv/p61-ko.webm")
    if not take.exists():
        import re
        text = re.search(r"korean = \((.*?)\)\n", Path("artifacts/phase6.1/tests/probe.py").read_text(), re.S)[1]
        subprocess.run(["say", "-v", "Yuna", "-o", ".venv/p61-ko.aiff", eval("(" + text + ")")], check=True)
        subprocess.run([".venv/bin/ffmpeg", "-loglevel", "error", "-y", "-i", ".venv/p61-ko.aiff", "-c:a", "libopus", "-b:a", "48k", str(take)], check=True)
    take = take.read_bytes()
    check(call("/api/auth/signup", {"email": f"f-{time.time_ns()}@example.invalid", "password": uuid.uuid4().hex})[0] == 200, "sign-up")
    uid = call("/api/auth/me")[1]["user"]["id"]
    for name in sys.argv[1:] or ["model", "stt", "db", "service"]:
        print(f"\n== {name}", flush=True)
        globals()["case_" + name]()
finally:
    for p in children:
        if p.poll() is None:
            p.terminate()
    subprocess.run([*script, "stop", "check"], stdout=subprocess.DEVNULL)
print("\nRESULT", "all passed" if not failed else f"{failed} failed")
sys.exit(1 if failed else 0)
