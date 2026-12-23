"""Exercise the built site with local synthetic media. No real account or microphone."""
import json
import os
import subprocess
import sys
import uuid
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

app = Path("services/audio-pipeline/app").resolve()
sys.path.insert(0, str(app))
from toeic_bank import BANK

site = Path(os.environ.get("SPEAKUP_WEB", app / "static"))
assert (site / "transfer.html").is_file(), "Build apps/web first"
received = []
feedback = dict(text="Synthetic feedback", words=[], uncertain=[], confidence=None, wpm=None,
                fillers=[], gaps=[], feedback=None, metrics=dict(seconds=1, quiet=[], pitch=None,
                volume=None, emphasis=None), task=dict(status="checked", checks=[], grammar=[],
                clarity=None, style=[], corrected="", spoken="", notes=[], repeated=[],
                reading=None, coverage=None, active=None))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=site, **kwargs)

    def log_message(self, *args):
        pass

    def reply(self, obj):
        body = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/auth/me":
            self.reply(dict(user=dict(id="fixture", email="test@example.invalid", display_name="Demo")))
        elif self.path == "/api/toeic":
            self.reply(list(BANK.values()))
        elif self.path == "/offline.html":
            self.send_error(503)
        else:
            super().do_GET()

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        assert self.path == "/api/english" and bytes.fromhex("1a45dfa3") in body
        received.append(True)
        self.reply(feedback)


with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    # Release WebKit's references before removing this test-only persistent store.
    profile = str(uuid.uuid4())
    try:
        subprocess.run(["build/StudyWindowTest", str(server.server_port), profile], timeout=90, check=True)
    finally:
        server.shutdown()
        subprocess.run(["build/StudyWindowTest", "cleanup", profile], timeout=15, check=True)
assert received == [True]
