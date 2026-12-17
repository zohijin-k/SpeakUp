"""Generate the per-item evidence and license manifest alongside the public catalog."""

import hashlib
import json
import sys
from pathlib import Path

sys.path.insert(0, "services/audio-pipeline/app")
from toeic import PHOTOS
from toeic_bank import BANK, INTERVIEWS, OPINIONS, narration

images = [
    "A woman wearing a green apron arranging a bouquet of yellow flowers at a flower shop, vases on the counter",
    "Two adults seated opposite each other playing chess at an outdoor park table, trees in background",
    "A man with glasses repairing the front wheel of a red bicycle in a workshop with tools on wall",
    "Three adult office workers in a meeting, one standing and pointing at a whiteboard, two seated at table with a laptop",
    "A woman carrying a brown cardboard box between shelves in a warehouse",
    "Two adult men paddling a yellow canoe on a lake with trees behind",
    "A male baker wearing white removing a tray of fresh bread from an oven in a bakery",
    "A woman in a blue shirt walking a brown dog on a leash on a sandy beach with ocean behind her",
    "Two adults in orange safety vests sweeping fallen leaves with brooms on a sidewalk, city buildings behind",
    "A man wearing headphones seated at a desk speaking into a microphone in a recording studio, a computer monitor on desk",
]
assets = Path("apps/web/public/toeic")
scripts = dict(narration())
license_map = {
    "author": "SpeakUp original text, passages, questions and timetables. MIT (repository LICENSE).",
    "picture": "Created for SpeakUp with built-in OpenAI image generation. Generated illustrations of fictional scenes, no third-party source image. Distributed with this project under its license to the extent of the contributors' rights.",
    "audio": "Original scripts synthesized offline. Piper TTS 1.9.2 (GPL-3.0-or-later tool, not bundled), rhasspy/piper-voices en_US-ljspeech-medium (repository MIT, LJ Speech public domain). Only the output recordings are distributed with this project.",
}
entries = {}
for key, q in BANK.items():
    s, n = q["set"] - 1, q["number"]
    if n <= 2:
        criteria = {"reference": q["prompt"]}
    elif n <= 4:
        scene, *patterns = PHOTOS[s * 2 + n - 3]
        criteria = {
            "scene": scene,
            "cues": dict(
                zip(["person", "action", "object", "detail", "space"], patterns)
            ),
        }
    elif n <= 7:
        _, topic, *required = INTERVIEWS[s][n - 3]
        criteria = {"topic": topic, "elements": required or ["선택", "이유"]}
    elif n == 8:
        criteria = {"required": [q["sheet"]["date"], q["sheet"]["venue"]]}
    elif n == 9:
        criteria = {
            "correct": q["sheet"]["rows"][1],
            "reject": "incorrect time in prompt",
        }
    elif n == 10:
        criteria = {"paired": q["sheet"]["rows"][2:]}
    else:
        criteria = {"topic": OPINIONS[s][2], "elements": ["주장", "이유", "사례"]}
    entries[key] = {
        "text": "author",
        "assets": [q[k] for k in ("intro", "direction", "audio", "image") if q.get(k)],
        "criteria": criteria,
    }
files = {}
for path in sorted(assets.iterdir()):
    name = path.name
    if path.suffix == ".mp3":
        detail = {"source": "audio", "script": scripts[name]}
    else:
        detail = {
            "source": "picture",
            "description": images[int(path.stem.split("-")[1])],
        }
    files[name] = {
        **detail,
        "bytes": path.stat().st_size,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
    }
assert set(files) == {name for e in entries.values() for name in e["assets"]}
assert len({x["sha256"] for x in files.values()}) == 60
Path("artifacts/phase4/manifest.json").write_text(
    json.dumps(
        {"sources": license_map, "questions": entries, "files": files},
        ensure_ascii=False,
        indent=2,
    )
    + "\n"
)
