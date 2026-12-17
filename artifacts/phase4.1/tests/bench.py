"""Generate once. Compare isolated local models against fixed WebM bytes."""

import hashlib
import json
import os
import sys
import resource
import subprocess
import time
import wave
from contextlib import chdir
from pathlib import Path
from unittest.mock import patch

temp = Path(".venv/q41")
out = Path("artifacts/phase4.1/evidence")
original = json.loads(Path("artifacts/phase4/evidence/local.json").read_text())
extra = [
    ("short", "s5q5", "I swim daily."),
    ("short", "s4q5", "Mystery novels twice a week."),
    ("pause", "s1q5", "I ride my bike.|It takes about twenty minutes."),
    ("pause", "s3q5", "I use a tablet.|I meet my team twice a week."),
    (
        "repeat",
        "s5q7",
        "I prefer, I prefer running alone because I can set my own pace.",
    ),
    ("repeat", "s2q5", "I cook rice, rice and eggs every morning."),
    ("grammar", "s2q6", "My uncle taught me last year. He have a small restaurant."),
    (
        "grammar",
        "s1q6",
        "I didn't went to the airport yesterday. I took the bus to work.",
    ),
    ("grammar", "s4q6", "I read at night. My friends and I are in a book club."),
    (
        "grammar",
        "s3q7",
        "I prefer video because it helps me focus. Does she have a camera?",
    ),
    (
        "photo",
        "s1q3",
        "A woman is holding flowers behind the counter. She has an apron.",
    ),
    ("schedule", "s1q8", "The forum is at Harbor Hall on the twelfth of May."),
    (
        "opinion",
        "s5q11",
        "I support flexible hours because I can avoid traffic. For example, I leave after rush hour.",
    ),
    ("fragment", "s1q7", "Because."),
    ("silence", "s1q6", ""),
]
data = [(r["id"], r["id"], "original", r["original"]) for r in original] + [
    (f"h{i:02}", q, g, t) for i, (g, q, t) in enumerate(extra)
]


def file(k):
    return temp / (k + ".webm")


if sys.argv[1] == "make":
    from piper_tts import PiperVoice

    voice = PiperVoice.load(".venv/lj.onnx")
    for k, q, g, t in data:
        if file(k).exists():
            continue
        wav = temp / "in.wav"
        with wave.open(str(wav), "wb") as w:
            w.setparams((1, 2, 22050, 0, "NONE", ""))
            for i, part in enumerate(t.split("|")):
                if i or not part:
                    w.writeframes(bytes(22050 * 2 * 4))
                if part:
                    for chunk in voice.synthesize(part):
                        w.writeframes(chunk.audio_int16_bytes)
        subprocess.run(
            [
                "ffmpeg",
                "-nostdin",
                "-loglevel",
                "error",
                "-i",
                wav,
                "-c:a",
                "libopus",
                file(k),
            ],
            check=True,
        )
    sys.exit()
from fastapi.testclient import TestClient

name, model = sys.argv[1:3]
os.environ.update(
    STT_PROVIDER="local",
    WHISPER_MODEL=str((temp / model).resolve()) if model != "base" else "base",
    WHISPER_DEVICE="cpu",
    WHISPER_COMPUTE_TYPE="int8",
)
app = Path(
    sys.argv[3] if len(sys.argv) > 3 else "services/audio-pipeline/app"
).resolve()
sys.path.insert(0, str(app))
with chdir(app):
    import main
client = TestClient(main.app)


def send(q, b):
    return (
        client.post(
            "/api/english",
            data={"question": q, "owner": "A"},
            files={"audio": ("sample.webm", b, "audio/webm")},
        )
        .raise_for_status()
        .json()
    )


with (
    patch.object(main, "identity", return_value={"id": "A"}),
    (out / (name + ".jsonl")).open("w") as f,
):
    send(data[0][1], file(data[0][0]).read_bytes())
    for k, q, g, t in data:
        b = file(k).read_bytes()
        start = time.perf_counter()
        r = send(q, b)
        elapsed = time.perf_counter() - start
        a = r["task"]
        row = dict(
            id=k,
            q=q,
            group=g,
            ref=t.replace("|", " "),
            sha=hashlib.sha256(b).hexdigest(),
            text=r["text"],
            uncertain=r["uncertain"],
            status=a["status"],
            coverage=a["coverage"],
            grammar=a["grammar"],
            spoken=a["spoken"],
            s=round(elapsed, 4),
            rssMiB=round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2**20, 1),
        )
        print(json.dumps(row, ensure_ascii=False), file=f, flush=True)
        print(k, a["status"], row["s"], flush=True)
        (temp / f"{name}-{k}.json").write_text(json.dumps(r))
