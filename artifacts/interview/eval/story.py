"""Agreement of the free talk and presentation check with hand-written labels. Made-up speech, local model only.

  OLLAMA_MODEL=qwen3:4b OLLAMA_BASE_URL=http://127.0.0.1:11434/v1 .venv/bin/python artifacts/interview/eval/story.py dev|test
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
from services.coach.app import story  # noqa: E402


async def main(name):
    data = json.loads((Path(__file__).parent / "stories.json").read_text())[name]
    totals, began = {}, time.time()
    for x in data:
        with contextlib.redirect_stdout(io.StringIO()):
            out = await story.review(story.StoryRequest(kind=x["kind"], text=" ".join(x["s"])))
        items = {i.id: i.quote for i in out.items}
        for key in [k for k, *_ in story.KINDS[x["kind"]]["items"]]:
            quote = items.get(key, "")
            # The check may split a sentence further than the sample does.
            right = any(quote in x["s"][i - 1] for i in x[key]) if quote and x[key] else not quote and not x[key]
            tally = totals.setdefault(key, [0, 0, 0, 0])
            tally[0] += right
            tally[1] += 1
            tally[2] += bool(quote) and not right
            tally[3] += not quote and not right
            if not right:
                print(f"  {x['id']} {key}: got {quote or '-'!r}, label {x[key]}")
    for key, (right, n, invented, missed) in totals.items():
        print(f"{key}: {right}/{n} agree, {invented} wrongly found, {missed} missed")
    print(f"{sum(t[0] for t in totals.values())}/{sum(t[1] for t in totals.values())} in all, {(time.time() - began) / len(data):.1f}s each")


asyncio.run(main(sys.argv[1]))
