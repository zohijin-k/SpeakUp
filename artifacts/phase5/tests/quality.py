"""Synthetic English controls. Reference tasks and edits are authored before inference."""

import json
import os
import subprocess
import tempfile
import time
import uuid
import wave
from pathlib import Path

import httpx
from piper_tts import PiperVoice

# category, prompt, reference task numbers, expected correction, utterance
cases = [
    (
        "normal",
        "park-02",
        "12",
        "",
        "I visit the park every Sunday and usually play tennis there.",
    ),
    (
        "agreement",
        "home-01",
        "12",
        "I is",
        "I is comfortable in my room. I can see two lamps beside my bed.",
    ),
    (
        "STT challenge",
        "local-03",
        "12",
        "",
        "We went to Jeju last June and stopped in Seogwipo for lunch.",
    ),
    ("off topic", "park-02", "", "", "My laptop needs a new battery."),
    ("partial", "bike-02", "1", "", "I work out twice a week."),
    ("short", "music-02", "12", "", "Every morning on my phone."),
    (
        "long unrelated",
        "cafe-02",
        "",
        "",
        "Last night I watched a documentary about the ocean. The camera followed a whale for hours and then the whole crew went back to the harbor because the weather was getting worse.",
    ),
    (
        "paraphrase",
        "park-02",
        "12",
        "",
        "At dawn on Saturdays you'll find me jogging around the pond.",
    ),
    (
        "past",
        "local-03",
        "12",
        "didn't went",
        "We didn't went to Busan last year. We drove to Seoul and stopped in Daejeon.",
    ),
    ("role omission", "shopping-07", "1", "", "Could you wrap this for me please?"),
    (
        "ask",
        "bike-06",
        "12",
        "",
        "How much is it per hour? Does that include a helmet?",
    ),
    (
        "opinion",
        "park-09",
        "12",
        "",
        "Parks should host concerts because families can enjoy music together.",
    ),
    (
        "modal",
        "park-02",
        "12",
        "can to play",
        "I go every morning. I can to play tennis there.",
    ),
    (
        "style",
        "home-01",
        "12",
        "",
        "My room is very very cozy. There is a chair beside the bed.",
    ),
    (
        "self repair",
        "local-03",
        "12",
        "",
        "We went to Seoul, I mean Suwon, and we stopped at a bakery.",
    ),
    # Additional controls following the first run. Report separately.
    (
        "service request",
        "cafe-07",
        "12",
        "",
        "Could I reserve a table for four near the window? We like the view.",
    ),
    (
        "role unrelated",
        "music-08",
        "",
        "",
        "There was a heavy storm yesterday. Now the bridge is closed.",
    ),
    (
        "two tenses",
        "film-03",
        "12",
        "",
        "I watched a musical. The opening scene really stood out.",
    ),
    (
        "conditional",
        "home-05",
        "12",
        "",
        "If I were in an apartment I would hear people upstairs, unlike in a detached house.",
    ),
    ("problem", "phone-08", "1", "", "I noticed two identical charges on my bill."),
    ("question omitted", "transit-06", "", "", "I have two tickets in my bag."),
    (
        "two requests",
        "transit-06",
        "12",
        "",
        "What is the fare? Do I have to change trains?",
    ),
    (
        "habit agreement",
        "music-02",
        "12",
        "I goes",
        "I goes to work with music every morning. I use headphones.",
    ),
    (
        "negative past",
        "local-03",
        "12",
        "did not ate",
        "We went to Seoul. We stopped at a cafe but did not ate anything.",
    ),
    (
        "story",
        "music-04",
        "12",
        "",
        "I heard that song at my graduation. Years later it played on the radio and I cried.",
    ),
    # Fresh controls after adding guards for disconnected context.
    (
        "new unrelated",
        "shopping-08",
        "",
        "",
        "The museum just opened a new exhibition. It is free for all visitors.",
    ),
    (
        "new alternative",
        "transit-06",
        "12",
        "",
        "Could you tell me the price and whether this train goes straight through?",
    ),
    (
        "new solve",
        "music-08",
        "12",
        "",
        "Both bands booked this room for the same time. Could we each use half an hour?",
    ),
    (
        "new grammar",
        "home-02",
        "12",
        "I goes",
        "I goes straight to the sofa after work and relax with a book.",
    ),
    (
        "new correct",
        "home-02",
        "12",
        "",
        "After work I usually head straight for the sofa and relax with a book.",
    ),
    # Held back until the sentence level anchors were in place.
    (
        "final question",
        "film-06",
        "12",
        "",
        "Are there subtitles? Which seats are left?",
    ),
    ("final omission", "phone-06", "2", "", "When will my screen be ready?"),
    ("final fragment", "bike-02", "1", "", "Once or twice a week."),
    (
        "final role",
        "work-08",
        "",
        "",
        "It was sunny yesterday so I sat outside for lunch.",
    ),
    (
        "final style",
        "cafe-07",
        "12",
        "",
        "I would like to reserve a table. Could we sit in a quiet corner?",
    ),
]
if os.getenv("QA_HOLDOUT"):
    cases = json.loads(Path(__file__).with_name("holdout.json").read_text())
client = httpx.Client(
    base_url=os.getenv("QA_OPIC_URL", "http://127.0.0.1:18001/api/"),
    timeout=150,
    trust_env=False,
)
assert client.get("opic").status_code == 401
uid = (
    client.post(
        "auth/signup",
        json={"email": f"{uuid.uuid4()}@example.test", "password": str(uuid.uuid4())},
    )
    .raise_for_status()
    .json()["user"]["id"]
)
bank = {q["question_id"]: q for q in client.get("opic").json()}
assert (
    client.post(
        "opic/review", data={"owner": "foreign", "question": "op-home-01", "text": "hi"}
    ).status_code
    == 403
)
assert (
    client.post(
        "english",
        data={"owner": "foreign", "question": "op-home-01"},
        files={"audio": ("x", b"x")},
    ).status_code
    == 403
)
print("PASS unauthenticated, foreign owner audio and text")
voice = PiperVoice.load(".venv/lj.onnx")
for name, key, expected, edit, text in cases:
    q = bank["op-" + key]
    data = {"question": q["question_id"], "owner": uid}
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "a.wav"
        with wave.open(str(wav), "wb") as out:
            voice.synthesize_wav(text, out)
        webm = subprocess.check_output(
            [
                ".venv/bin/ffmpeg",
                "-loglevel",
                "error",
                "-i",
                wav,
                "-c:a",
                "libopus",
                "-f",
                "webm",
                "pipe:1",
            ]
        )
    fixtures = Path("artifacts/phase5/evidence/synthetic")
    fixtures.mkdir(exist_ok=True)
    fixture = fixtures / (name.replace(" ", "-") + ".webm")
    if fixture.exists():
        webm = fixture.read_bytes()
    else:
        fixture.write_bytes(webm)
    for mode in ("audio", "confirmed"):
        start = time.monotonic()
        if mode == "audio":
            result = (
                client.post(
                    "english", data=data, files={"audio": ("answer.webm", webm)}
                )
                .raise_for_status()
                .json()
            )
            task = result["task"]
            trans = result["text"]
        else:
            task = (
                client.post("opic/review", data=dict(data, text=text))
                .raise_for_status()
                .json()
            )
            trans = text
        assert all(v in trans for v in task["evidence"].values())
        got = "".join(
            str(i)
            for i, k in enumerate(q["expected_communicative_tasks"], 1)
            if k in task["evidence"]
        )
        print(
            json.dumps(
                dict(
                    mode=mode,
                    case=name,
                    expected=expected,
                    got=got,
                    edit=edit,
                    text=trans,
                    seconds=round(time.monotonic() - start, 2),
                    **task,
                ),
                ensure_ascii=False,
            ),
            flush=True,
        )
