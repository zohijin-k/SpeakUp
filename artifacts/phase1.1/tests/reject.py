"""Negative controls. No model invocation, only the real validator and mocked HTTP responses."""

import sys, json, asyncio
from pathlib import Path
from unittest.mock import patch
import httpx

sys.path[:0] = [str(Path.cwd()), str(Path.cwd() / "services/coach")]
from app.agent import AgentTriggerRequest
from app.local import respond
from app.questions import observe
from pydantic import ValidationError

question = "제가 방금 말한 속도가 너무 빠른 편인가요?"
req = AgentTriggerRequest(
    kind="content",
    payload={"manual": True, "segment": question},
    context={
        "wpm": 1,
        "session_elapsed_s": 12,
        "speech_windows": [{"t": 10, "seconds": 10, "text": ("우리 동네에서 " * 17)}],
    },
)
assert observe(question, req.context)[0]["wpm"] == 204
assert observe("말이 느린가요?", req.context)[0]["band"] == "빠름"


async def run():
    for name, msg in [
        ("echo", question),
        ("unrelated", "오늘은 날씨가 맑으니 외출하셔도 좋습니다."),
        ("empty agreement", "네, 맞아요. 정말 그렇습니다. 잘하고 있습니다."),
        ("no measurement", "시선이 불안정합니다. 천천히 읽어 보세요."),
        ("fake score", "평가 결과는 93점입니다. 천천히 읽어 보세요."),
        ("opposite", "더 빠르게 말하면서 속도를 높이세요."),
        ("null", None),
        ("instruction_echo", "작성 과제는 빠른 말 속도를 늦추게 지도하세요."),
        ("blank", "   "),
    ]:
        calls = []

        async def fake(*args, **kwargs):
            calls.append(True)
            return httpx.Response(
                200,
                request=httpx.Request("POST", "http://local.invalid"),
                json={"message": {"content": json.dumps({"practice_advice": msg})}},
            )

        with patch.object(httpx.AsyncClient, "post", fake):
            try:
                await respond(req)
            except (ValidationError, ValueError):
                assert len(calls) == 2
                print("PASS failed both invalid generations", name)
            else:
                raise AssertionError(name)
    req.context.session_elapsed_s = 50
    assert observe(question, req.context)[0]["wpm"] is None
    print("PASS stale data discarded, bare WPM ignored")


asyncio.run(run())

# Boundary checks use synthetic, timed utterances, independently of the model.
from app.agent import MultimodalContext

for words, seconds, expected in [
    (30, 7.5, None),
    (5, 9, None),
    (22, 12, 110),
    (34, 12, 170),
    (52, 15, 208),
    (12, 10, 72),
]:
    ctx = MultimodalContext(
        session_elapsed_s=seconds,
        speech_windows=[dict(t=seconds, seconds=seconds, text="단어 " * words)],
    )
    obs, _ = observe("지금 말하는 템포가 빠른 편일까요?", ctx)
    assert obs["wpm"] == expected
    if expected in (110, 170):
        assert obs["band"] == "권장 범위"
    print("PASS boundary", words, seconds, obs["band"], obs["wpm"])
ctx.previous_question = question
ctx.previous_answer = "의미 단위로 끊어서 읽어 보세요."
assert observe("그럼 더 자세히 알려 주세요.", ctx)[0]["intent"] == "pace"
assert observe("그럼 시선은 어떻게 처리할까요?", ctx)[0]["intent"] == "general"
print("PASS follow-up and topic change")
