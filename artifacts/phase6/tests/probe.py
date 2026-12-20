"""Development probe of one running SpeakUp server: sign-up, login, text review and audio analysis.

Used to compare the host run with the default Docker Compose run on the same inputs. The speech is
synthetic: macOS `say` writes it to a file (nothing is played) and ffmpeg encodes it as the browser would.
The account is a throwaway one, so point this only at a check server, never at the learner's server.

  .venv/bin/python artifacts/phase6/tests/probe.py http://127.0.0.1:28000
"""
import http.cookiejar
import json
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

base = sys.argv[1].rstrip("/")
assert ":8000" not in base, "not the learner's server"
samples = {
    "op-home-01": "My favorite spot at home is the chair next to my bedroom window. Around me I can see a small lamp, my desk and a shelf full of books.",
    "op-home-02": "When I get home I usually take a shower and cook a simple dinner in the kitchen. Then I relax on the sofa and listen to music to unwind.",
    "op-home-03": "Last weekend I took a walk near my house in the evening. Along the way I discovered a small bakery on a quiet street behind my apartment.",
}
spoken = "I usually go there twice a week because it is close to my house."
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def call(path, data=None, form=None, body=None, headers=None):
    if form:
        body = urllib.parse.urlencode(form).encode()
    elif data is not None:
        body, headers = json.dumps(data).encode(), {"Content-Type": "application/json"}
    try:
        res = opener.open(urllib.request.Request(base + path, body, headers or {}), timeout=600)
        return res.status, json.loads(res.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, None


mail, word = f"probe-{time.time_ns()}@example.invalid", uuid.uuid4().hex
print("health", call("/api/health/db")[0], "signup", call("/api/auth/signup", {"email": mail, "password": word})[0])
uid = call("/api/auth/me")[1]["user"]["id"]
print("logout", call("/api/auth/logout", {})[0], "me after logout", call("/api/auth/me")[0],
      "login", call("/api/auth/login", {"email": mail, "password": word})[0])
question = next(q for q in call("/api/toeic")[1] if q["kind"] == "interview")["id"]
print("toeic text review", call("/api/toeic/review", form={"owner": uid, "question": question, "text": spoken})[1]["status"])
for q, text in samples.items():
    t = time.time()
    out = call("/api/opic/review", form={"owner": uid, "question": q, "text": text})[1]
    print("opic text review", q, out["status"], "evidence", len(out["evidence"]), "of 2", f"{time.time() - t:.1f}s")
ffmpeg = ".venv/bin/ffmpeg" if Path(".venv/bin/ffmpeg").exists() else "ffmpeg"
with tempfile.TemporaryDirectory() as folder:
    for q, text in [(question, spoken), (question, spoken), *list(samples.items())[:2]]:
        subprocess.run(["say", "-v", "Samantha", "-o", folder + "/a.aiff", text], check=True)
        subprocess.run([ffmpeg, "-nostdin", "-loglevel", "error", "-y", "-i", folder + "/a.aiff", "-c:a", "libopus", "-b:a", "48k", folder + "/a.webm"], check=True)
        b = uuid.uuid4().hex
        body = "".join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n' for k, v in (("question", q), ("owner", uid))).encode()
        body += (f'--{b}\r\nContent-Disposition: form-data; name="audio"; filename="a.webm"\r\nContent-Type: audio/webm\r\n\r\n'.encode()
                 + Path(folder + "/a.webm").read_bytes() + f"\r\n--{b}--\r\n".encode())
        t = time.time()
        status, out = call("/api/english", body=body, headers={"Content-Type": f"multipart/form-data; boundary={b}"})
        print("audio", q, status, f"{time.time() - t:.1f}s", "task", out and out["task"]["status"], "transcript check", out and out["review"]["state"],
              "audio seconds", out and out["metrics"]["seconds"])
