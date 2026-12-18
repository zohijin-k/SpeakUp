"""A/B/C attribution on the *same* frozen recordings. Does not change scoring."""

import ast
import hashlib
import json
import uuid
from pathlib import Path

import httpx

root = Path("artifacts/phase5")
ev = root / "evidence"
cases = next(
    ast.literal_eval(n.value)
    for n in ast.parse((root / "tests/quality.py").read_text()).body
    if isinstance(n, ast.Assign) and getattr(n.targets[0], "id", "") == "cases"
)
cases += json.loads((root / "tests/holdout.json").read_text())
baseline = {}
for log in ["quality", "holdout"]:
    for line in (ev / f"{log}.log").read_text().splitlines():
        if line.startswith("{"):
            r = json.loads(line)
            baseline[r["case"], r["mode"]] = r
assert len(cases) == 50 and len(baseline) == 100
client = httpx.Client(
    base_url="http://127.0.0.1:18001/api/", timeout=150, trust_env=False
)
user = (
    client.post(
        "auth/signup",
        json={"email": f"{uuid.uuid4()}@example.test", "password": str(uuid.uuid4())},
    )
    .raise_for_status()
    .json()["user"]["id"]
)
bank = {q["question_id"]: q for q in client.get("opic").raise_for_status().json()}
with (ev / "pairs.jsonl").open("w") as out:
    for i, (case, key, expected, error, reference) in enumerate(cases, 1):
        qid = "op-" + key
        question = bank[qid]
        tasks = question["expected_communicative_tasks"]
        data = {"question": qid, "owner": user}
        audio = (ev / "synthetic" / (case.replace(" ", "-") + ".webm")).read_bytes()
        result = (
            client.post("english", data=data, files={"audio": ("test.webm", audio)})
            .raise_for_status()
            .json()
        )

        def review(text, data=data):
            return (
                client.post("opic/review", data={**data, "text": text})
                .raise_for_status()
                .json()
            )

        auto = result["task"]
        raw = result["text"]
        same = review(raw)
        confirmed = review(reference)

        def labels(task, tasks=tasks):
            return "".join(
                str(n) for n, k in enumerate(tasks, 1) if k in task["evidence"]
            )

        for task, src in [(auto, raw), (same, raw), (confirmed, reference)]:
            assert task["status"] != "failed" and all(
                v in src for v in task["evidence"].values()
            )
        original = baseline[case, "audio"]
        verified = baseline[case, "confirmed"]
        assert (
            original["expected"] == verified["expected"] == expected
            and verified["text"] == reference
        )
        item = {
            "n": i,
            "case": case,
            "qid": qid,
            "prompt": question["prompt"],
            "tasks": tasks,
            "expected": expected,
            "reference": reference,
            "grammar_target": error,
            "sha256": hashlib.sha256(audio).hexdigest(),
            "audio": result,
            "raw_review": same,
            "confirmed": confirmed,
            "abc": [labels(x) for x in (auto, same, confirmed)],
            "baseline": [original["got"], verified["got"]],
            "identical_stt": raw == original["text"],
        }
        print(json.dumps(item, ensure_ascii=False), file=out, flush=True)
        print(i, case, item["abc"], item["baseline"], item["identical_stt"], flush=True)
