"""Docker mode: Ollama faults as seen from inside the containers, full temporary disk, forced stop.

  .venv/bin/python artifacts/phase6.1/tests/docker_faults.py
"""
import http.cookiejar
import json
import os
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

base = "http://127.0.0.1:28000"
audio = "speakup-check-audio"
script = ["bash", "artifacts/phase6/run/speakup.sh"]
rows = {r["id"]: r for r in map(json.loads, Path("artifacts/phase5.1/evidence/final-after.jsonl").read_text().splitlines())}
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
failed = 0


def check(ok, label, *detail):
    global failed
    failed += not ok
    print("PASS" if ok else "FAIL", label, *detail, flush=True)


def call(path, body=None, kind="application/json"):
    try:
        r = opener.open(urllib.request.Request(base + path, body, {"Content-Type": kind} if body else {}), timeout=100)
        return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:80]
    except OSError as e:
        return 0, type(e).__name__


def english(rid):
    b = uuid.uuid4().hex
    body = "".join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n' for k, v in {"question": rows[rid]["q"], "owner": uid}.items()).encode()
    body += f'--{b}\r\nContent-Disposition: form-data; name="audio"; filename="a.webm"\r\nContent-Type: audio/webm\r\n\r\n'.encode()
    return call("/api/english", body + Path(f"artifacts/phase5.1/evidence/final/{rid}.webm").read_bytes() + f"\r\n--{b}--\r\n".encode(), f"multipart/form-data; boundary={b}")


def sh(*command):
    return subprocess.run(command, capture_output=True, text=True)


def fault(name):
    urllib.request.urlopen("http://127.0.0.1:21434/__fault?set=" + name).read()


proxy = subprocess.Popen([sys.executable, "artifacts/phase6.1/tests/ollama_proxy.py", "21434"])
try:
    time.sleep(1)
    subprocess.run([*script, "start", "check", "docker"], env={**os.environ, "SPEAKUP_OLLAMA": "http://127.0.0.1:21434"}, check=True, stdout=subprocess.DEVNULL)
    call("/api/auth/signup", json.dumps({"email": f"d-{time.time_ns()}@example.invalid", "password": uuid.uuid4().hex}).encode())
    uid = call("/api/auth/me")[1]["user"]["id"]
    for name, reason in (("drop", "unreachable"), ("missing", "model missing"), ("garbage", None), ("slow", None)):
        fault(name)
        s, o = english("o01")
        check(s == 200 and len(o["text"]) > 20 and o["task"]["status"] == "failed" and not o["task"]["evidence"], f"docker {name}: transcript kept, task failed, no evidence invented")
        if reason:
            state = call("/api/health/ready")[1]
            check(state["review"].get("reason") == reason and state["coach"].get("reason") == reason, f"docker {name}: both services report the cause", reason)
        fault("pass")
        s, o = english("o01")
        check(s == 200 and o["task"]["status"] == "complete" and all(q in o["text"] for q in o["task"]["evidence"].values()), f"docker {name}: retry answers with quotes", list(o["task"]["evidence"]))
    print("     log:", [x for x in sh("docker", "logs", audio).stdout.splitlines() if "[review]" in x], flush=True)

    # Fill the container's temporary folder on a small disk of its own: same image, /tmp of 60 KB.
    net = sh("docker", "inspect", "-f", "{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{end}}", audio).stdout.strip()
    vars_ = [x for x in json.loads(sh("docker", "inspect", "-f", "{{json .Config.Env}}", audio).stdout)]
    mount = Path(".venv/whisper/base").resolve()
    command = ["docker", "run", "-d", "--rm", "--name", "speakup-check-full", "--network", net, "-p", "127.0.0.1:28011:8000", "--tmpfs", "/tmp:size=200k",
               "-v", f"{mount}:/models/base:ro", "--add-host", "host.docker.internal:host-gateway"]
    for x in vars_:
        command += ["-e", x]
    sh(*command, "speakup-check-audio")
    real, base = base, "http://127.0.0.1:28011"
    for _ in range(60):
        if call("/api/health/db")[0] == 200:
            break
        time.sleep(1)
    s, o = english("o01")
    check(s in (422, 500), "disk full while decoding: an error, no result", s, o)
    sh("docker", "exec", "speakup-check-full", "sh", "-c", "head -c 190000 /dev/zero > /tmp/fill")
    s, o = english("o01")
    check(s in (422, 500), "disk already full: an error, no result", s, o)
    check(sh("docker", "exec", "speakup-check-full", "ls", "/tmp").stdout.split() == ["fill"], "disk full: nothing of the recording left in /tmp")
    check(call("/api/auth/me")[0] == 200, "disk full: the service keeps running, still signed in")
    sh("docker", "stop", "speakup-check-full")
    base = real
    s, o = english("o01")
    check(s == 200 and o["task"]["status"] == "complete", "space available again: the same recording is analysed")

    # Forced stop in the middle of an analysis, then the normal stop and start of the script.
    job = threading.Thread(target=english, args=("t01",))
    job.start()
    time.sleep(0.6)
    sh("docker", "kill", audio)
    job.join()
    left = sh("sh", "-c", f"docker cp {audio}:/tmp - | tar -t").stdout
    print("     left in the killed container:", [x for x in left.split() if "answer" in x], flush=True)
    subprocess.run([*script, "restart", "check"], env={**os.environ, "SPEAKUP_OLLAMA": "http://127.0.0.1:21434"}, check=True, stdout=subprocess.DEVNULL)
    check("answer" not in sh("docker", "exec", audio, "ls", "-R", "/tmp").stdout, "after restart: no recording in the container")
    s, o = english("t01")
    check(s == 200 and call("/api/auth/me")[0] == 200, "after restart: still signed in, same recording analysed")
finally:
    sh("docker", "stop", "speakup-check-full")
    subprocess.run([*script, "stop", "check"], stdout=subprocess.DEVNULL)
    proxy.terminate()
print("RESULT", "all passed" if not failed else f"{failed} failed")
sys.exit(1 if failed else 0)
