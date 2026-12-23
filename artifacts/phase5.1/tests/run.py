"""Paired local HTTP test. Only account lookup is stubbed."""

import csv
import hashlib
import json
import os
import sys
import time
from contextlib import chdir
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

root = Path("artifacts/phase5.1")
ev = root / "evidence"
version, part = sys.argv[1:]
app = Path(
    ".venv/q51/baseline" if version == "before" else "services/audio-pipeline/app"
).resolve()
os.environ.update(
    STT_PROVIDER="local",
    WHISPER_MODEL="base",
    WHISPER_DEVICE="cpu",
    WHISPER_COMPUTE_TYPE="int8",
)
sys.path.insert(0, str(app))
with chdir(app):
    import main
    import opic
    import toeic
client = TestClient(main.app)


def read(file):
    return [json.loads(x) for x in Path(file).read_text().splitlines()]


def cases():
    if part == "final":
        for r in csv.DictReader((root / "tests/final.tsv").open(), delimiter="\t"):
            yield r, ev / "final" / (r["id"] + ".webm")
    if part == "opic":
        for x in read("artifacts/phase5/evidence/pairs.jsonl"):
            g = x["confirmed"]["grammar"]
            r = {
                "id": f"p{x['n']:02}",
                "text": x["reference"],
                "q": x["qid"],
                "expect": x["expected"] or "-",
                "edit": g[0]["source"] + ">" + g[0]["replacement"] if g else "-",
                "type": x["case"],
                "sha": x["sha256"],
            }
            yield (
                r,
                Path("artifacts/phase5/evidence/synthetic")
                / (x["case"].replace(" ", "-") + ".webm"),
            )
    if part == "toeic":
        for x in read("artifacts/phase4.1/evidence/after.jsonl"):
            yield (
                {
                    "id": x["id"],
                    "text": x["ref"],
                    "q": x["q"],
                    "sha": x["sha"],
                    "type": x["group"],
                    "edit": {
                        "h06": "He have>He has",
                        "h07": "didn't went>didn't go",
                    }.get(x["id"], "-"),
                },
                Path(".venv/q41") / (x["id"] + ".webm"),
            )


def send(q, data):
    start = time.monotonic()
    info = {"owner": "A", "question": q}
    exam = "opic" if q.startswith("op-") else "toeic"
    if isinstance(data, bytes):
        reply = client.post(
            "/api/english", data=info, files={"audio": ("a.webm", data)}
        )
    else:
        reply = client.post(f"/api/{exam}/review", data={**info, "text": data})
    result = reply.raise_for_status().json()
    result["seconds"] = round(time.monotonic() - start, 4)
    return result


with (
    patch.object(main, "identity", return_value={"id": "A"}),
    (ev / f"{part}-{version}.jsonl").open("w") as f,
):
    send("s1q5", (ev / "probes/a01.webm").read_bytes())
    if part != "toeic":
        send("op-bike-06", "How much is a helmet?")
    for row, path in cases():
        data = path.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        assert sha == row.get("sha", sha)
        row["sha"] = sha
        q = row["q"]
        r = send(q, data)
        question = opic.BANK.get(q) or toeic.BANK[q]
        row.update(
            kind=question.get("question_type", question.get("kind")),
            tasks=question.get("expected_communicative_tasks"),
            auto=r,
        )
        if row["text"]:
            row["review"] = send(q, row["text"])
        print(json.dumps(row, ensure_ascii=False), file=f, flush=True)
        print(row["id"], r["task"]["status"], r["seconds"], flush=True)
