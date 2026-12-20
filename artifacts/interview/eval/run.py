"""Agreement of the answer check with hand-written labels. Made-up answers, local model only.

  OLLAMA_MODEL=qwen3:4b OLLAMA_BASE_URL=http://127.0.0.1:11434/v1 .venv/bin/python artifacts/interview/eval/run.py dev|test
"""

import asyncio
import contextlib
import io
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))
from services.coach.app import answer  # noqa: E402


async def main(name):
    data = json.loads((Path(__file__).parent / "answers.json").read_text())[name]
    totals, began = {}, time.time()
    for x in data:
        req = answer.ReviewRequest(question=x["q"], role=x["role"], answer=" ".join(x["a"]))
        with contextlib.redirect_stdout(io.StringIO()):
            out = await answer.review(req)
        items = {i.id: i for i in out.items}
        kinds = ("action", "result") if x["kind"] == "experience" else ("example", "link")
        if items and set(items) != set(kinds):
            print(x["id"], "WRONG KIND", list(items))
        for key in kinds:
            quote = items[key].quote if key in items else ""
            right = quote in [x["a"][i - 1] for i in x[key]] if x[key] else not quote
            tally = totals.setdefault(key, [0, 0, 0, 0])  # right, all, praise without evidence, missed
            tally[0] += right
            tally[1] += 1
            tally[2] += bool(quote) and not right
            tally[3] += not quote and not right
            if not right:
                print(f"  {x['id']} {key}: got {quote or '-'!r}, label {x[key]}")
        if (out.status == "unrelated") and x["answered"]:
            print(f"  {x['id']} wrongly called unrelated")
    for key, (right, n, invented, missed) in totals.items():
        print(f"{key}: {right}/{n} agree, {invented} without evidence, {missed} missed")
    print(f"{sum(t[0] for t in totals.values())}/{sum(t[1] for t in totals.values())} in all, {(time.time() - began) / len(data):.1f}s each")


asyncio.run(main(sys.argv[1]))
