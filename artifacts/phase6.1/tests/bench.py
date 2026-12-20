"""Processing time and memory of one Whisper model in one run mode. Same synthetic clips for all.

  .venv/bin/python artifacts/phase6.1/tests/bench.py host|docker base|small|medium

Starts and stops the check profile itself. Times are wall-clock seconds at the client, one request at a
time. Accuracy is not judged here: a faster model is not a better one.
  load      Whisper load time reported by the service at start
  first     first whole analysis after a start (includes one-time compilation of the pitch code)
  stt       transcription only (POST /transcribe, time measured by the service)
  toeic     whole analysis: decode, transcription, acoustic measures, rules
  opic      the same plus the local Ollama review
"""
import http.cookiejar
import json
import os
import re
import statistics
import subprocess
import sys
import threading
import time
import urllib.request
import uuid
from pathlib import Path

mode, model = sys.argv[1:3]
base = "http://127.0.0.1:28000"
script = ["bash", "artifacts/phase6/run/speakup.sh"]
env = {**os.environ, "SPEAKUP_WHISPER": model}
rows = [json.loads(x) for x in Path("artifacts/phase5.1/evidence/final-after.jsonl").read_text().splitlines()]
spoken = [r for r in rows if r["type"] != "silent"]
picked = [r for r in spoken if r["id"][0] == "t"][:10] + [r for r in spoken if r["id"][0] == "o"][:10]
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def call(path, body=None, kind="application/json"):
    return json.loads(opener.open(urllib.request.Request(base + path, body, {"Content-Type": kind} if body else {}), timeout=300).read())


def upload(path, row, fields):
    b = uuid.uuid4().hex
    body = "".join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n' for k, v in fields.items()).encode()
    body += f'--{b}\r\nContent-Disposition: form-data; name="audio"; filename="a.webm"\r\nContent-Type: audio/webm\r\n\r\n'.encode()
    body += Path(f"artifacts/phase5.1/evidence/final/{row['id']}.webm").read_bytes() + f"\r\n--{b}--\r\n".encode()
    t = time.perf_counter()
    out = call(path, body, f"multipart/form-data; boundary={b}")
    return time.perf_counter() - t, out


def memory():
    if mode == "docker":
        text = subprocess.run(["docker", "exec", "speakup-check-audio", "cat", "/proc/1/status"], capture_output=True, text=True).stdout
        return tuple(int(re.search(k + r":\s+(\d+)", text)[1]) / 1024 for k in ("VmRSS", "VmHWM"))
    pid = Path(".venv/phase6-check/run/web.pid").read_text().split("\n")[0]
    return (int(subprocess.run(["ps", "-o", "rss=", "-p", pid], capture_output=True, text=True).stdout) / 1024,) * 2


def spread(values):
    values = sorted(values)
    return {"p50": round(statistics.median(values), 2), "p95": round(values[min(len(values) - 1, round(0.95 * len(values)))], 2), "n": len(values)}


t = time.perf_counter()
subprocess.run([*script, "start", "check", mode], env=env, check=True, stdout=subprocess.DEVNULL)
out = {"mode": mode, "model": model, "start_s": round(time.perf_counter() - t, 1)}
try:
    log = (subprocess.run(["docker", "logs", "speakup-check-audio"], capture_output=True, text=True).stdout if mode == "docker"
           else Path(".venv/phase6-check/run/web.log").read_text())
    out["load_s"] = float(re.findall(r"\[STT\] loaded in ([\d.]+)s", log)[-1])
    assert call("/api/health/ready")["stt"]["model"] == model
    call("/api/auth/signup", json.dumps({"email": f"b-{time.time_ns()}@example.invalid", "password": uuid.uuid4().hex}).encode())
    uid = call("/api/auth/me")["user"]["id"]
    peak, stop = [0.0], threading.Event()

    def sample():
        while not stop.is_set():
            peak[0] = max(peak[0], memory()[1])
            stop.wait(0.3)
    threading.Thread(target=sample, daemon=True).start()
    analyse = lambda r: upload("/api/english", r, {"question": r["q"], "owner": uid})[0]
    out["idle_mib"] = round(memory()[0])
    out["first_s"] = round(analyse(picked[0]), 1)
    upload("/transcribe?language=en", picked[0], {})
    out["stt"] = spread([upload("/transcribe?language=en", r, {})[1]["server_elapsed_s"] for r in picked])
    rounds = []
    times = {"t": [], "o": []}
    for _ in range(2):
        for r in picked:
            times[r["id"][0]].append(analyse(r))
        rounds.append(round(memory()[0]))
    out["toeic"], out["opic"] = spread(times["t"]), spread(times["o"])
    stop.set()
    out["rss_mib_after_round"] = rounds
    out["peak_mib"] = round(peak[0])
finally:
    subprocess.run([*script, "stop", "check"], env=env, stdout=subprocess.DEVNULL)
print(json.dumps(out), flush=True)
