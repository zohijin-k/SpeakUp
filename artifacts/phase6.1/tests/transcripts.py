"""Transcript and task result of the 50 synthetic Phase 5.1 answers, compared with the Phase 5.1 record.

  .venv/bin/python artifacts/phase6.1/tests/transcripts.py http://127.0.0.1:28000 [id ...]
"""
import http.cookiejar, json, sys, time, urllib.request, uuid
from pathlib import Path
base = sys.argv[1]; ids = sys.argv[2:]
rows = {r["id"]: r for r in map(json.loads, Path("artifacts/phase5.1/evidence/final-after.jsonl").read_text().splitlines())}
op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(path, body=None, headers=None):
    r = op.open(urllib.request.Request(base + path, body, headers or {}), timeout=300); return json.loads(r.read())
call("/api/auth/signup", json.dumps({"email": f"tx-{time.time_ns()}@example.invalid", "password": uuid.uuid4().hex}).encode(), {"Content-Type": "application/json"})
uid = call("/api/auth/me")["user"]["id"]
diff = 0
for rid in ids or list(rows):
    row = rows[rid]; b = uuid.uuid4().hex
    body = "".join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n' for k, v in (("question", row["q"]), ("owner", uid))).encode()
    body += f'--{b}\r\nContent-Disposition: form-data; name="audio"; filename="a.webm"\r\nContent-Type: audio/webm\r\n\r\n'.encode() + Path(f"artifacts/phase5.1/evidence/final/{rid}.webm").read_bytes() + f"\r\n--{b}--\r\n".encode()
    out = call("/api/english", body, {"Content-Type": f"multipart/form-data; boundary={b}"})
    same = out["text"] == row["auto"]["text"]; diff += not same
    st = out["task"]["status"], row["auto"]["task"]["status"]
    print(rid, "text", "same" if same else "DIFF", "task", st[0], "(5.1 " + st[1] + ")", "review", out["review"]["state"], "(5.1 " + row["auto"]["review"]["state"] + ")", "conf", out["confidence"], row["auto"].get("confidence"))
    if not same: print("   now:", out["text"]); print("   5.1:", row["auto"]["text"])
print("transcripts differing", diff, "of", len(ids or rows))
