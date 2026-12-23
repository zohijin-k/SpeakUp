"""Disposable second stack. Inject only model failures, retain real DB, FFmpeg, Whisper and rules."""

import os, sys, json, subprocess, threading, time, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import httpx

root = Path.cwd()
os.environ.update(
    PYTHONPATH=str(root),
    WHISPER_MODEL="base",
    STT_PROVIDER="local",
    HF_HUB_OFFLINE="1",
    NUMBA_CACHE_DIR=str(root / ".venv/numba"),
    PATH=str(root / ".venv/bin") + ":" + os.environ["PATH"],
    DATABASE_URL=f"postgresql://speakup:{os.environ['QA_DB_PASSWORD']}@127.0.0.1:38463/speakup",
    LLM_PROVIDER="ollama",
    OLLAMA_BASE_URL="http://127.0.0.1:18104/v1",
    AUDIO_URL="http://127.0.0.1:18101",
    AGGREGATOR_URL="http://127.0.0.1:18102",
    COACH_URL="http://127.0.0.1:18103",
)
procs = []
calls = 0


class Mock(BaseHTTPRequestHandler):
    def do_POST(self):
        global calls
        calls += 1
        self.rfile.read(int(self.headers["Content-length"]))
        valid = dict(choices=["pace_slow.link"])
        invalid = [
            dict(rubric={"logic": 50}),
            dict(impact="blunder"),
            dict(strength=22),
            dict(choices=["pace_fast.pause", "invented 99"]),
        ]
        response = invalid[calls - 1] if calls <= len(invalid) else valid
        self.send_response(200)
        self.end_headers()
        self.wfile.write(
            json.dumps(dict(message=dict(content=json.dumps(response)))).encode()
        )

    def log_message(self, *args):
        pass


def launch(folder, port, code):
    proc = subprocess.Popen(
        [
            sys.executable,
            "-c",
            code
            + f'\nimport uvicorn;uvicorn.run(main.app, port={port}, log_level="error")',
        ],
        cwd=root / "services" / folder,
    )
    procs.append(proc)
    for _ in range(200):
        if proc.poll() is not None:
            raise RuntimeError(folder)
        try:
            httpx.get(f"http://127.0.0.1:{port}/healthz")
            return
        except httpx.HTTPError:
            time.sleep(0.15)
    raise TimeoutError(folder)


try:
    launch("coach", 18103, "from app import main")
    launch("aggregator", 18102, "from app import main")
    launch(
        "audio-pipeline/app",
        18101,
        """
import main
from speech import stt
from routes import recordings
from unittest.mock import Mock
original=stt.transcribe
def fail(*a,**kw):
    if mock.call_count==1:raise RuntimeError('STT outage')
    if mock.call_count>2:raise AssertionError('repeated STT')
    return original(*a,**kw)
mock=stt.transcribe=Mock(side_effect=fail)
original_signals=recordings.analyze_prosody
def signals(*a,**kw):
    if recordings.analyze_prosody.call_count==1:raise RuntimeError('prosody outage')
    return original_signals(*a,**kw)
recordings.analyze_prosody=Mock(side_effect=signals)
""",
    )
    client = httpx.Client(base_url=os.environ["AUDIO_URL"], timeout=60)
    client.post(
        "/api/auth/signup",
        json={
            "email": uuid.uuid4().hex + "@example.test",
            "password": uuid.uuid4().hex,
        },
    ).raise_for_status()
    sid = client.post(
        "/api/sessions", json={"title": "test", "scenario": "presentation"}
    ).json()["session"]["id"]
    key = dict(session_id=sid, attempt="fault")
    client.post("/session/start", json=key).raise_for_status()
    wav = (root / "artifacts/baseline-verification/evidence/K.wav").read_bytes()
    assert (
        client.post("/analyze", data=key, files={"audio": ("K.wav", wav)}).json()[
            "stage"
        ]
        == "stt"
    )
    assert client.post("/analyze", data=key).json()["stage"] == "signals"
    audio = client.post("/analyze", data=key).raise_for_status().json()
    assert audio == client.post("/analyze", data=key).json() and audio["stt_segments"]
    print(
        "PASS one upload -> injected STT failure -> injected prosody failure -> real Whisper result reused",
        len(audio["stt_segments"]),
    )

    def end(**kwargs):
        return client.post("/session/end", json=key | kwargs).raise_for_status().json()

    down = end(**{k: audio[k] for k in ["stt_segments", "prosody_frames"]})
    assert (
        down["ai_status"] == "failed"
        and down["report"]["rubric"] is None
        and not down["report"]["overall_summary"]
    )
    assert down == end()
    print(
        "PASS closed Ollama port",
        down["reason"],
        "score",
        down["report"]["accuracy_overall"],
    )
    with ThreadingHTTPServer(("127.0.0.1", 18104), Mock) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        for count in (2, 4):
            bad = end(retry=True)
            assert (
                calls == count
                and bad["ai_status"] == "failed"
                and bad["report"] == down["report"]
            )
            print("PASS invalid model contract, bounded repair", count, bad["reason"])
        ok = end(retry=True)
        assert ok["ai_status"] == "complete" and ok == end(retry=True) and calls == 5
        for field in [
            "accuracy_overall",
            "accuracy_per_axis",
            "quality_buckets",
            "score_timeline",
            "annotated_moments",
            "subtitle_segments",
        ]:
            assert ok["report"][field] == down["report"][field]
        print(
            "PASS mock recovery and duplicate end, quantitative data unchanged", calls
        )
        server.shutdown()
finally:
    for p in procs:
        p.terminate()
    for p in procs:
        p.wait()
