"""Decode actual captured files. Never play audio."""

import hashlib
import json
import os
import re
from pathlib import Path
import av
import numpy as np
import psycopg

root = Path("artifacts/phase2")
work = Path(".venv")
server = (work / "phase2-audio.log").read_text()


def inspect(path, expected, sha=None):
    data = path.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    if sha:
        assert digest == sha
    with av.open(str(path)) as container:
        kinds = [s.type for s in container.streams]
        if expected == "audio":
            assert kinds == ["audio"]
        elif path.suffix in [".mp4", ".webm"]:
            assert sorted(kinds) == ["audio", "video"]
        frames = hits = sound = orange = peak = 0
        for frame in container.decode():
            if isinstance(frame, av.AudioFrame):
                sound += frame.samples
                continue
            frames += 1
            rgb = frame.to_ndarray(format="rgb24")
            r, g, b = rgb.transpose(2, 0, 1)
            count = int(np.count_nonzero((r > 190) & (b > 185) & (g < 85)))
            peak = max(peak, count)
            hits += count >= 100
            orange += (
                np.count_nonzero((r > 210) & (g > 110) & (g < 197) & (b < 115)) >= 500
            )
        print(
            path.name,
            kinds,
            "frames",
            frames,
            "magenta_frames",
            hits,
            "max_pixels",
            peak,
            "orange_frames",
            orange,
            "samples",
            sound,
            digest,
        )
        if "audio" in kinds:
            assert sound
        if expected == "camera":
            assert frames and hits == frames
        else:
            assert hits == 0
        if expected == "avatar":
            assert frames and orange > frames * 0.9


inspect(work / "phase2.y4m", "camera")
for mode in ["camera", "avatar", "voice"]:
    info = json.loads((root / "evidence" / f"{mode}.json").read_text())
    inspect(
        work / f"phase2-{mode}.webm",
        "audio" if mode == "voice" else mode,
        info["saved"],
    )
    if info["mp4"]:
        inspect(work / f"phase2-{mode}.mp4", mode, info["mp4"])
    for request in info["files"]:
        digest = request["sha"]
        role = {
            "/analyze": "_webm_to_wav",
            "/transcribe": "transcribe",
            "/convert/mp4": "_video_to_mp4",
        }[request["path"]]
        line = next(
            line
            for line in server.splitlines()
            if line.startswith("MEDIA " + role + " ") and line.endswith(digest)
        )
        print("server", mode, request["path"], line)
        if request["mime"].startswith("audio/"):
            inspect(work / f"submitted-{digest}.webm", "audio", digest)
        elif mode == "avatar":
            assert request["path"] == "/convert/mp4" and digest == info["saved"]
    print("PASS byte agreement", mode)
for file in sorted((root / "screens").glob("*.png")):
    inspect(
        file,
        "camera"
        if file.name in ["camera-record.png", "camera-replay.png"]
        else "screen",
    )
remaining = [
    p for p in (work / "phase2-temp").rglob("*") if p.is_file() and p.name != ".ses"
]
assert not remaining, remaining
print("PASS no remaining temporary media")

with psycopg.connect(
    host="127.0.0.1",
    port=38463,
    user="speakup",
    password=os.environ["QA_DB_PASSWORD"],
    dbname="speakup",
) as c:
    assert not c.execute(
        "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND data_type='bytea'"
    ).fetchall()
    rows = c.execute("""SELECT s.last_report->>'mode',to_jsonb(s)::text, to_jsonb(m)::text FROM sessions s
        LEFT JOIN agent_messages m ON s.id=m.session_id WHERE s.last_report ? 'mode'""").fetchall()
    modes = set()
    for mode, s, m in rows:
        modes.add(mode)
        assert not re.search(
            r"data:(?:video|image)|base64,|blob:http|[a-zA-Z0-9+/]{300,}",
            s + (m or ""),
            re.I,
        )
    assert modes == {"camera", "voice", "avatar"}
    print(
        "PASS PostgreSQL sessions + messages",
        len(rows),
        "joined rows, no bytea columns or inline media markers",
    )
