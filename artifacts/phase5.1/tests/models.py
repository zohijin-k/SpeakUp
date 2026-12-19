"""Separate CPU processes. Raw public transcripts and audio stay outside the report."""

import csv
import hashlib
import json
import math
import re
import resource
import statistics
import subprocess
import sys
import time
import zipfile
from collections import Counter
from pathlib import Path

sys.path.insert(0, "services/audio-pipeline/app")
from stt import STT

root = Path("artifacts/phase5.1")
cache = Path(".venv/q51")
ev = root / "evidence"
mode, name = sys.argv[1:]
labels = ["key", "number", "time", "place", "error", "filler"]


def samples():
    if mode == "probes":
        for row in csv.DictReader((root / "tests/probes.tsv").open(), delimiter="\t"):
            yield (
                row["id"],
                (ev / "probes" / (row["id"] + ".webm")).read_bytes(),
                row["text"],
                row,
            )
    else:
        assert mode == "public"
        for speaker in ("HJK", "HKK"):
            with zipfile.ZipFile(cache / (speaker + ".zip")) as z:
                for i in range(1, 9):
                    key = f"arctic_a{i:04}"
                    paths = {
                        x.rsplit(".", 1)[1]: x
                        for x in z.namelist()
                        if x.endswith(
                            ("/wav/" + key + ".wav", "/transcript/" + key + ".txt")
                        )
                    }
                    yield (
                        speaker + "-" + key,
                        z.read(paths["wav"]),
                        z.read(paths["txt"]).decode().strip(),
                        {},
                    )


def norm(s):
    nums = [
        "zero",
        "one",
        "two",
        "three",
        "four",
        "five",
        "six",
        "seven",
        "eight",
        "nine",
        "ten",
        "eleven",
        "twelve",
        "thirteen",
        "fourteen",
        "fifteen",
        "sixteen",
        "seventeen",
        "eighteen",
        "nineteen",
        "twenty",
    ]
    s = re.sub(r"([ap])\.m\.", r"\1m", s.lower().replace("’", "'"))
    s = re.sub(r"\b(\d+):00\b", r"\1", s)
    s = s.replace("7:30", "seven thirty")
    return [
        nums[int(w)] if w.isdigit() and int(w) < len(nums) else w
        for w in re.findall(r"[a-z0-9]+(?:'[a-z]+)?", s)
    ]


def edits(a, b):
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        row = [i]
        for j, y in enumerate(b, 1):
            row.append(min(prev[j] + 1, row[-1] + 1, prev[j - 1] + (x != y)))
        prev = row
    return prev[-1]


def decode(data):
    subprocess.run(
        [
            ".venv/bin/ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-i",
            "pipe:0",
            "-ar",
            "16000",
            "-ac",
            "1",
            wav,
        ],
        input=data,
        check=True,
    )
    return engine.transcribe(str(wav), "en")["full_text"]


wav = cache / (name + "-input.wav")
start = time.monotonic()
engine = STT(
    "base" if name == "base" else str(cache / name), "cpu", "int8", provider="local"
)
load = time.monotonic() - start
decode((ev / "probes/a01.webm").read_bytes())
totals = Counter()
times = []
with (ev / f"{mode}-{name}.jsonl").open("w") as f:
    for key, data, ref, row in samples():
        start = time.monotonic()
        hyp = decode(data)
        times.append(round(time.monotonic() - start, 4))
        a, b = norm(ref), norm(hyp)
        stats = {"words": len(a), "errors": edits(a, b)}
        for label in labels:
            if row.get(label):
                term = " ".join(norm(row[label]))
                assert f" {term} " in " " + " ".join(a) + " "
                stats[label] = int(f" {term} " in " " + " ".join(b) + " ")
                stats[label + "_n"] = 1
        totals.update(stats)
        record = dict(
            id=key, sha=hashlib.sha256(data).hexdigest(), s=times[-1], **stats
        )
        if row:
            record["text"] = hyp
        print(json.dumps(record), file=f, flush=True)
print(
    json.dumps(
        dict(
            mode=mode,
            model=name,
            n=len(times),
            wer=round(totals["errors"] / totals["words"] * 100, 2),
            **totals,
            load=round(load, 2),
            p50=statistics.median(times),
            p95=sorted(times)[math.ceil(0.95 * len(times)) - 1],
            rss=round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2**20),
        )
    )
)
