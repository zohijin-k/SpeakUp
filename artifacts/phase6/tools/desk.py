"""Local validation desk for Phase 6.

Receives the recordings a learner chooses to export from the SpeakUp page, keeps them in a private
folder outside the repository, and serves the page where a person writes down what was actually said
and reviews the feedback. Listens on 127.0.0.1 only. Nothing is sent anywhere else.

  python desk.py --port 8090 --data ~/SpeakUp-private/phase6 --app http://127.0.0.1:8000
"""

import argparse
import base64
import hashlib
import json
import re
import shutil
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("--port", type=int, required=True)
parser.add_argument("--data", required=True)
parser.add_argument("--app", required=True, help="origin of the SpeakUp page that may export")
args = parser.parse_args()
data = Path(args.data).expanduser()
for name in ("clips", "items", "refs", "review", "judged"):
    (data / name).mkdir(parents=True, exist_ok=True)
data.chmod(0o700)
page = Path(__file__).with_name("desk.html")
ident = re.compile(r"^[A-Za-z0-9-]{8,64}$")
own = f"http://127.0.0.1:{args.port}"


def read(kind, key):
    path = data / kind / (key + ".json")
    return json.loads(path.read_text()) if path.exists() else None


def write(kind, key, value):
    path = data / kind / (key + ".json")
    path.write_text(json.dumps(value, ensure_ascii=False, indent=1))
    path.chmod(0o600)


def log(name, value):
    with (data / name).open("a") as f:
        f.write(json.dumps(value, ensure_ascii=False) + "\n")


def summary(item):
    key = item["id"]
    ref = read("refs", key)
    return {
        "id": key,
        "exam": item["exam"],
        "kind": item["kind"],
        "label": item["label"],
        "created": item["created"],
        "seconds": item.get("seconds"),
        "question": item["question"]["id"],
        "attempt": item.get("attempt"),
        "reference": bool(ref),
        "unclear": bool(ref and ref.get("unclear")),
        "review": (data / "review" / (key + ".json")).exists(),
        "judged": (data / "judged" / (key + ".json")).exists(),
    }


def items():
    rows = [json.loads(p.read_text()) for p in sorted((data / "items").glob("*.json"))]
    rows.sort(key=lambda r: r["created"])
    # First answer, second answer… of the same question by the same account.
    seen = {}
    for r in rows:
        k = (r["account"], r["exam"], r["question"]["id"])
        seen[k] = seen.get(k, 0) + 1
        r["attempt"] = seen[k]
    return rows


def store(body):
    saved = 0
    for item in body["items"]:
        key = item["id"]
        if not ident.match(key):
            raise ValueError("id")
        clip = base64.b64decode(item.pop("audio"))
        sha = hashlib.sha256(clip).hexdigest()
        target = data / "clips" / key
        # A recording is never replaced. A second export only refreshes what the app stored about it.
        if target.exists() and hashlib.sha256(target.read_bytes()).hexdigest() != sha:
            raise ValueError("recording changed: " + key)
        if not target.exists():
            target.write_bytes(clip)
            target.chmod(0o600)
        item.update(sha=sha, bytes=len(clip), account=body["account"], exported=body["exported"])
        write("items", key, item)
        saved += 1
    log("exports.jsonl", {"at": body["exported"], "account": body["account"], "count": saved, "consent": body.get("consent")})
    return saved


class Desk(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def send(self, code, body=b"", kind="application/json", extra=()):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if self.headers.get("Origin") == args.app:
            self.send_header("Access-Control-Allow-Origin", args.app)
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
        for k, v in extra:
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def body(self):
        return json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")

    def do_OPTIONS(self):
        self.send(204)

    def local(self):
        # Only requests addressed to this computer by its loopback address are answered.
        if self.headers.get("Host") == f"127.0.0.1:{args.port}":
            return True
        self.send(403, {"error": "host"})
        return False

    def do_GET(self):
        if not self.local():
            return
        path = self.path.split("?")[0]
        if path == "/":
            return self.send(200, page.read_bytes(), "text/html; charset=utf-8")
        if path == "/api/ping":
            return self.send(200, {"ok": True, "app": args.app})
        if path == "/api/items":
            return self.send(200, [summary(i) for i in items()])
        if path == "/api/notes":
            notes = data / "notes.jsonl"
            return self.send(200, [json.loads(x) for x in notes.read_text().splitlines()] if notes.exists() else [])
        m = re.match(r"^/api/item/([A-Za-z0-9-]{8,64})$", path)
        if m:
            key = m.group(1)
            item = next((i for i in items() if i["id"] == key), None)
            if not item:
                return self.send(404)
            ref = read("refs", key)
            # Until a person has written the reference, nothing the system produced is shown.
            out = {
                "id": key,
                "exam": item["exam"],
                "kind": item["kind"],
                "label": item["label"],
                "created": item["created"],
                "attempt": item["attempt"],
                "question": item["question"],
                "reference": ref,
                "review": read("review", key) if ref else None,
                "judged": read("judged", key) if ref else None,
            }
            return self.send(200, out)
        m = re.match(r"^/clip/([A-Za-z0-9-]{8,64})$", path)
        if m and (data / "clips" / m.group(1)).exists():
            clip = (data / "clips" / m.group(1)).read_bytes()
            kind = (read("items", m.group(1)) or {}).get("type") or "audio/webm"
            span = re.match(r"bytes=(\d*)-(\d*)", self.headers.get("Range", ""))
            if span:
                start = int(span.group(1) or 0)
                end = min(int(span.group(2) or len(clip) - 1), len(clip) - 1)
                return self.send(206, clip[start : end + 1], kind,
                                 [("Content-Range", f"bytes {start}-{end}/{len(clip)}"), ("Accept-Ranges", "bytes")])
            return self.send(200, clip, kind, [("Accept-Ranges", "bytes")])
        self.send(404)

    def do_POST(self):
        if not self.local():
            return
        origin = self.headers.get("Origin")
        path = self.path
        try:
            if path == "/export":
                if origin != args.app:
                    return self.send(403, {"error": "origin"})
                return self.send(200, {"saved": store(self.body())})
            # Everything else is only for the desk page itself.
            if origin not in (None, own):
                return self.send(403, {"error": "origin"})
            m = re.match(r"^/api/(reference|judgement|delete)/([A-Za-z0-9-]{8,64})$", path)
            if m and read("items", m.group(2)):
                what, key = m.groups()
                value = self.body()
                if what == "reference":
                    value["saved"] = time.time()
                    write("refs", key, value)
                    # A changed reference invalidates the comparison that was built from the old one.
                    for kind in ("review", "judged"):
                        (data / kind / (key + ".json")).unlink(missing_ok=True)
                elif what == "judgement":
                    if not read("refs", key):
                        return self.send(409, {"error": "reference first"})
                    value["saved"] = time.time()
                    write("judged", key, value)
                else:
                    (data / "clips" / key).unlink(missing_ok=True)
                    for kind in ("items", "refs", "review", "judged"):
                        (data / kind / (key + ".json")).unlink(missing_ok=True)
                return self.send(200, {"ok": True})
            if path == "/api/note":
                value = self.body()
                value["saved"] = time.time()
                log("notes.jsonl", value)
                return self.send(200, {"ok": True})
            if path == "/api/purge" and self.body().get("confirm") == "DELETE":
                for kind in ("clips", "items", "refs", "review", "judged", "stt"):
                    shutil.rmtree(data / kind, ignore_errors=True)
                    (data / kind).mkdir(exist_ok=True)
                for name in ("notes.jsonl", "exports.jsonl"):
                    (data / name).unlink(missing_ok=True)
                return self.send(200, {"ok": True})
        except (ValueError, KeyError, json.JSONDecodeError) as e:
            return self.send(400, {"error": str(e)})
        self.send(404)


ThreadingHTTPServer(("127.0.0.1", args.port), Desk).serve_forever()
