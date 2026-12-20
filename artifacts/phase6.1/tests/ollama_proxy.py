"""A stand-in address for the local Ollama that can be made to fail on request. Development check only.

Requests pass through to the real Ollama (127.0.0.1:11434) unless a fault is set, so the learner's
Ollama is never stopped or changed. Listens on 127.0.0.1 only.

  python ollama_proxy.py 21434
  curl '127.0.0.1:21434/__fault?set=missing'      pass | missing | slow | garbage | wrong | cut | drop
"""
import json
import sys
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

fault = "pass"
chats = 0


class Proxy(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def answer(self, code, body, length=None):
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(length or len(body)))
        self.end_headers()
        self.wfile.write(body)

    def forward(self, body=None):
        try:
            with urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:11434" + self.path, body, {"Content-Type": "application/json"}), timeout=200) as r:
                self.answer(r.status, r.read())
        except urllib.error.HTTPError as e:
            self.answer(e.code, e.read())

    def do_GET(self):
        global fault
        if self.path.startswith("/__fault"):
            fault = self.path.split("set=")[-1] if "set=" in self.path else fault
            return self.answer(200, json.dumps({"fault": fault, "chats": chats}).encode())
        if fault == "drop":
            self.close_connection = True
            return self.connection.close()
        if fault == "missing":
            return self.answer(200, b'{"models":[]}')
        self.forward()

    def do_POST(self):
        global chats
        body = self.rfile.read(int(self.headers["Content-Length"]))
        chats += 1
        if fault == "drop":
            self.close_connection = True
            return self.connection.close()
        if fault == "missing":
            return self.answer(404, b'{"error":"model not found, try pulling it first"}')
        if fault == "slow":
            time.sleep(80)
            return self.answer(200, b"{}")
        if fault == "garbage":
            return self.answer(200, json.dumps({"message": {"content": "The score is 95. Excellent!"}}).encode())
        if fault == "wrong":  # valid JSON, keys of the request's schema, values that were never offered
            keys = json.loads(body).get("format", {}).get("properties", {"x": 0})
            return self.answer(200, json.dumps({"message": {"content": json.dumps({k: 99 for k in keys})}}).encode())
        if fault == "cut":
            self.answer(200, b'{"message":{"content":"{', 5000)
            self.close_connection = True
            return self.connection.close()
        self.forward(body)

    def log_message(self, *args):
        pass


ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Proxy).serve_forever()
