"""Repeated-use check of the check profile (development check, synthetic speech, no device).

Sends the 50 synthetic Phase 5.1 answers through POST /api/english again and again, as one signed-in
account would over a long sitting, and watches failures, response time drift and the memory of the
audio service.

  bash artifacts/phase6/run/speakup.sh start check
  .venv/bin/python artifacts/phase6/tests/soak.py [rounds=4]
"""
import http.cookiejar
import json
import statistics
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

base = "http://127.0.0.1:28000"
rounds = int(sys.argv[1]) if len(sys.argv) > 1 else 4
pid = Path(".venv/phase6-check/run/web.pid").read_text().strip()
rows = [json.loads(x) for x in Path("artifacts/phase5.1/evidence/final-after.jsonl").read_text().splitlines()]
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def call(path, body=None, headers=None):
    try:
        res = opener.open(urllib.request.Request(base + path, body, headers or {}), timeout=300)
        return res.status, json.loads(res.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, None


def rss():
    return int(subprocess.run(["ps", "-o", "rss=", "-p", pid], capture_output=True, text=True).stdout or 0) / 1024


call("/api/auth/signup", json.dumps({"email": f"soak-{time.time_ns()}@example.invalid", "password": "check-only-pass"}).encode(),
     {"Content-Type": "application/json"})
uid = call("/api/auth/me")[1]["user"]["id"]
began = time.time()
print(f"start rss {rss():.0f} MiB", flush=True)
summary = []
for n in range(rounds):
    times = {"toeic": [], "opic": []}
    failed = changed = 0
    for row in rows:
        clip = Path(f"artifacts/phase5.1/evidence/final/{row['id']}.webm").read_bytes()
        b = uuid.uuid4().hex
        body = "".join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n' for k, v in (("question", row["q"]), ("owner", uid))).encode()
        body += f'--{b}\r\nContent-Disposition: form-data; name="audio"; filename="a.webm"\r\nContent-Type: audio/webm\r\n\r\n'.encode() + clip + f"\r\n--{b}--\r\n".encode()
        t = time.time()
        status, out = call("/api/english", body, {"Content-Type": f"multipart/form-data; boundary={b}"})
        times["opic" if row["q"].startswith("op-") else "toeic"].append(time.time() - t)
        failed += status != 200
        # The same recording gives the same transcript every round.
        changed += status == 200 and out["text"] != row["auto"]["text"]
    line = {"round": n + 1, "minutes": round((time.time() - began) / 60, 1), "requests": len(rows), "failed": failed,
            "transcript_differs_from_phase5.1": changed, "rss_mib": round(rss()),
            **{k + "_p50": round(statistics.median(v), 2) for k, v in times.items()}, **{k + "_max": round(max(v), 2) for k, v in times.items()}}
    summary.append(line)
    print(json.dumps(line), flush=True)
status, me = call("/api/auth/me")
print(json.dumps({"session_still_valid": status == 200, "total_requests": rounds * len(rows), "total_failed": sum(x["failed"] for x in summary)}))
