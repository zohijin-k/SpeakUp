"""End-to-end probe of one running SpeakUp server through its public API, with the real local models.

Development check. Speech is synthetic: the English answers are the Phase 5.1 clips, the Korean
free-practice take is written to a file by macOS `say` (nothing is played) and encoded by ffmpeg.
The account is a throwaway one, so this refuses the learner's address (port 8000).

  .venv/bin/python artifacts/phase6.1/tests/probe.py http://127.0.0.1:28000 [--state FILE] [--restore FILE]

--state FILE    after the run, write the account and what it saved, for a later --restore
--restore FILE  only check that the account, its session, report and message survived a restart
Every line starts with PASS or FAIL. Exit status 1 if any line failed.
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

args = sys.argv[1:]
base = args[0].rstrip("/")
assert ":8000" not in base, "not the learner's server"
option = {args[i]: args[i + 1] for i in range(1, len(args) - 1, 2)}
rows = {r["id"]: r for r in map(json.loads, Path("artifacts/phase5.1/evidence/final-after.jsonl").read_text().splitlines())}
clips = Path("artifacts/phase5.1/evidence/final")
texts = {
    "op-home-01": "My favorite spot at home is the chair next to my bedroom window. Around me I can see a small lamp, my desk and a shelf full of books.",
    "op-home-02": "When I get home I usually take a shower and cook a simple dinner in the kitchen. Then I relax on the sofa and listen to music to unwind.",
    "op-home-03": "Last weekend I took a walk near my house in the evening. Along the way I discovered a small bakery on a quiet street behind my apartment.",
}
korean = ("안녕하세요. 오늘은 제가 자주 가는 동네 공원을 소개하겠습니다. 음 이 공원은 집에서 걸어서 십 분 거리에 있고 어 큰 호수와 산책로가 있습니다. "
          "저는 주말 아침마다 그곳에서 달리기를 하고 음 벤치에 앉아서 책을 읽습니다. 그래서 스트레스를 풀고 싶을 때 이 공원을 추천하고 싶습니다. 감사합니다.")
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
failed = 0


def call(path, data=None, form=None, body=None, headers=None, timeout=600):
    if form:
        body = urllib.parse.urlencode(form).encode()
    elif data is not None:
        body, headers = json.dumps(data).encode(), {"Content-Type": "application/json"}
    try:
        res = opener.open(urllib.request.Request(base + path, body, headers or {}), timeout=timeout)
        return res.status, json.loads(res.read() or b"null")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"null")
        except ValueError:
            return e.code, None


def upload(path, fields, name, blob):
    b = uuid.uuid4().hex
    body = "".join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n' for k, v in fields.items()).encode()
    body += f'--{b}\r\nContent-Disposition: form-data; name="{name}"; filename="a.webm"\r\nContent-Type: audio/webm\r\n\r\n'.encode() + blob + f"\r\n--{b}--\r\n".encode()
    return call(path, body=body, headers={"Content-Type": f"multipart/form-data; boundary={b}"})


def check(ok, label, *detail):
    global failed
    failed += not ok
    print("PASS" if ok else "FAIL", label, *detail, flush=True)
    return ok


def quoted(out, source):
    """Every evidence quote is a sentence of the answer itself, never generated text."""
    return bool(out["evidence"]) and all(q in source for q in out["evidence"].values())


if "--restore" in option:
    saved = json.loads(Path(option["--restore"]).read_text())
    check(call("/api/auth/login", {"email": saved["email"], "password": saved["password"]})[0] == 200, "restore: login with the earlier account")
    sessions = call("/api/sessions")[1]["sessions"]
    kept = next((s for s in sessions if s["id"] == saved["session"]), None)
    check(kept is not None, "restore: free-practice session still listed")
    check(bool(kept) and (kept.get("last_report") or {}).get("marker") == saved["marker"], "restore: saved report snapshot unchanged")
    messages = call(f"/api/sessions/{saved['session']}/messages")[1]["messages"]
    check([m["content"] for m in messages] == saved["messages"], "restore: coach messages unchanged", len(messages))
    sys.exit(1 if failed else 0)

status, ready = call("/api/health/ready")
print("INFO /api/health/db", call("/api/health/db")[0], "/api/health/ready", status, json.dumps(ready, ensure_ascii=False) if status == 200 else "")
mail, word = f"probe-{time.time_ns()}@example.invalid", uuid.uuid4().hex
check(call("/api/auth/signup", {"email": mail, "password": word})[0] == 200, "sign-up")
uid = call("/api/auth/me")[1]["user"]["id"]
check(call("/api/auth/logout", {})[0] == 200 and call("/api/auth/me")[0] == 401 and call("/api/auth/login", {"email": mail, "password": word})[0] == 200,
      "logout, then login again")

question = next(q for q in call("/api/toeic")[1] if q["kind"] == "interview")["id"]
out = call("/api/toeic/review", form={"owner": uid, "question": question, "text": "I usually go there twice a week because it is close to my house."})[1]
check(out["status"] == "checked", "toeic text review", out["status"])
for q, text in texts.items():
    t = time.time()
    out = call("/api/opic/review", form={"owner": uid, "question": q, "text": text})[1]
    check(out["status"] == "complete" and len(out["evidence"]) == 2 and quoted(out, text), "opic text review", q, out["status"],
          "evidence", json.dumps(out["evidence"], ensure_ascii=False), f"{time.time() - t:.1f}s")

# Recorded answers: the Phase 5.1 clips whose expected task result is "met" in final.tsv.
for rid in ("t09", "t20", "o01", "o02", "o03"):
    row = rows[rid]
    t = time.time()
    status, out = upload("/api/english", {"question": row["q"], "owner": uid}, "audio", (clips / f"{rid}.webm").read_bytes())
    took = f"{time.time() - t:.1f}s"
    if status != 200:
        check(False, "audio", rid, row["q"], status, took)
    elif rid.startswith("t"):
        check(out["task"]["status"] == row["auto"]["task"]["status"] and out["text"] == row["auto"]["text"], "toeic audio", rid, row["q"],
              "task", out["task"]["status"], "transcript same as Phase 5.1", out["text"] == row["auto"]["text"], took)
    else:
        same = out["task"]["status"] == row["auto"]["task"]["status"] and sorted(out["task"]["evidence"]) == sorted(row["auto"]["task"]["evidence"])
        check(same and (not out["task"]["evidence"] or quoted(out["task"], out["text"])), "opic audio", rid, row["q"], "task", out["task"]["status"],
              "(Phase 5.1:", row["auto"]["task"]["status"] + ")", "evidence", json.dumps(out["task"]["evidence"], ensure_ascii=False), took)

# Free practice, voice mode: recording -> local STT and prosody -> local coach report -> one typed question.
sid = call("/api/sessions", {"title": "probe", "scenario": "presentation"})[1]["session"]["id"]
attempt = uuid.uuid4().hex
check(call("/session/start", {"session_id": sid, "attempt": attempt, "mode": "voice", "scenario": "presentation", "focus_goals": []})[0] == 200, "free practice: start")
ffmpeg = ".venv/bin/ffmpeg" if Path(".venv/bin/ffmpeg").exists() else "ffmpeg"
with tempfile.TemporaryDirectory() as folder:
    subprocess.run(["say", "-v", "Yuna", "-o", folder + "/a.aiff", korean], check=True)
    subprocess.run([ffmpeg, "-nostdin", "-loglevel", "error", "-y", "-i", folder + "/a.aiff", "-c:a", "libopus", "-b:a", "48k", folder + "/a.webm"], check=True)
    take = Path(folder + "/a.webm").read_bytes()
t = time.time()
status, heard = upload("/analyze", {"session_id": sid, "language": "ko", "attempt": attempt}, "audio", take)
check(status == 200 and bool(heard and heard["full_transcript"]), "free practice: local transcript and prosody", status,
      "segments", heard and len(heard["stt_segments"]), "frames", heard and len(heard["prosody_frames"]), f"{time.time() - t:.1f}s")
t = time.time()
status, end = call("/session/end", {"session_id": sid, "attempt": attempt, "stt_segments": heard["stt_segments"], "prosody_frames": heard["prosody_frames"]})
report = (end or {}).get("report") or {}
check(status == 200 and end["ai_status"] == "complete" and bool(report.get("overall_summary")), "free practice: coach report from the local model", status,
      "ai_status", end and end.get("ai_status"), "reason", end and end.get("reason"), "priorities", len(report.get("top_priorities") or []), f"{time.time() - t:.1f}s")
t = time.time()
status, answer = call("/api/coach/agent-feedback", {
    "session_id": sid, "kind": "content", "scenario": "presentation", "situation": "동네 공원 소개", "focus_goals": [],
    "payload": {"segment": "발표를 시작할 때 첫 문장을 어떻게 말하면 좋을까요?", "manual": True},
    "context": {"recent_transcript": heard["full_transcript"][:300]}, "recent_transcript": heard["full_transcript"][:300]})
check(status == 200 and bool(answer and answer.get("message")), "free practice: coach answers a typed question", status,
      (answer or {}).get("message") or (answer or {}).get("detail"), f"{time.time() - t:.1f}s")

# What the app stores in PostgreSQL for this account.
marker = uuid.uuid4().hex
saved = call("/api/sessions", {"id": sid, "title": "probe", "scenario": "presentation", "status": "done", "last_report": {"marker": marker, "ai_status": end and end.get("ai_status")}})
check(saved[0] == 200, "record: session with its report snapshot saved")
check(call(f"/api/sessions/{sid}/messages", {"role": "user", "content": "probe message " + marker})[0] == 200, "record: coach message saved")
if "--state" in option:
    Path(option["--state"]).write_text(json.dumps({"email": mail, "password": word, "session": sid, "marker": marker, "messages": ["probe message " + marker]}))
    Path(option["--state"]).chmod(0o600)
print("RESULT", "all passed" if not failed else f"{failed} failed")
sys.exit(1 if failed else 0)
