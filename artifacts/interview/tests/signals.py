"""Session ownership, live coaching and mock interview signal regression tests."""
import asyncio
import sys
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
from fastapi import HTTPException, Request, WebSocketDisconnect

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
from services.aggregator.app import main  # noqa: E402
from services.coach.app import local, main as coach  # noqa: E402
from services.coach.app.agent import AgentTriggerRequest  # noqa: E402


async def check(live):
    key = ("owner", "session", "answer")
    state = main.Attempt(main.Session(key[1], 0, "interview", []), mode="voice")
    listener = AsyncMock()
    if live:
        state.listeners.add(listener)
    source = AsyncMock()
    source.receive_json.side_effect = [
        {"kind": "prosody", "data": {"t_start": 0, "t_end": 5}},
        WebSocketDisconnect(),
    ]
    reply = httpx.Response(200, json={"hint": "ok"}, request=httpx.Request("POST", "http://localhost/live"))
    with patch.dict(main.attempts, {key: state}), patch.object(main, "identify", return_value=key), \
            patch.object(httpx.AsyncClient, "post", return_value=reply) as infer:
        await main.socket(source, "signals")
        assert len(state.session.prosody_frames) == 1
        assert infer.await_count == int(live)
        assert listener.send_json.await_count == int(live)


async def check_lookup():
    request = Request({"type": "http", "headers": [(b"cookie", b"test=example")]})
    ok = httpx.Response(200, json={"user_id": "owner"})
    for responses, status in [
        ([httpx.ReadTimeout("slow"), ok], 200),
        ([httpx.ReadTimeout("slow"), httpx.ReadTimeout("slow")], 503),
        ([httpx.ConnectError("offline")], 503),
        ([httpx.Response(200, json={})], 503),
        ([httpx.Response(200, json=[])], 503),
        ([httpx.Response(200, text="invalid")], 503),
        ([httpx.Response(502)], 503),
        ([httpx.Response(401)], 401),
        ([httpx.Response(403)], 403),
        ([httpx.Response(404)], 404),
    ]:
        with patch.object(httpx.AsyncClient, "get", side_effect=responses) as get:
            try:
                key = await main.identify(request, {"session_id": "test"})
            except HTTPException as error:
                assert error.status_code == status
            else:
                assert status == 200 and key == ("owner", "test", "default")
            assert get.await_count == len(responses)
            assert all(call.kwargs["headers"]["cookie"] == "test=example" for call in get.await_args_list)


async def check_pace():
    for rate, label in [(209, "빠름"), (62, "느림"), (145, "권장 범위"), (None, "자료 부족")]:
        request = AgentTriggerRequest(
            kind="speech_rate", payload={"wpm": rate}, context={"wpm": rate, "recent_transcript": "연습입니다."}
        )
        with patch.object(local, "structured", new_callable=AsyncMock) as infer:
            await local.respond(request)
        prompt = infer.await_args.args[2]
        assert label in prompt and "연습입니다." in prompt
        assert "WPM" not in prompt and str(rate) not in prompt
        assert request.context.wpm == rate


async def check_queue():
    """A burst shares one model without sharing any caller's prompt or answer."""
    request = AsyncMock()
    request.is_disconnected.return_value = False
    release = asyncio.Event()
    order = []

    async def respond(req):
        order.append(req.situation)
        await release.wait()
        return coach.AgentFeedbackResponse(message=req.situation, tone="nudge")

    def cue(i, manual=False):
        req = AgentTriggerRequest(kind="content", payload={"manual": manual}, situation=str(i))
        return coach.agent_feedback(req, request)

    with patch.object(coach, "PROVIDER", "ollama"), patch.object(local, "respond", respond):
        tasks = [asyncio.create_task(cue(i)) for i in range(8)]
        await asyncio.sleep(0)
        assert coach.automatic_slots.locked() and order == ["0"]
        try:
            await cue("overflow")
        except HTTPException as err:
            assert err.status_code == 429
        else:
            raise AssertionError("queue cap ignored")
        manual = asyncio.create_task(cue("manual", manual=True))
        await asyncio.sleep(0)
        assert not manual.done()
        tasks[-1].cancel()
        await asyncio.gather(tasks.pop(), return_exceptions=True)
        assert not coach.automatic_slots.locked()
        tasks.append(asyncio.create_task(cue(7)))
        release.set()
        replies = await asyncio.gather(*tasks)
        assert [r.message for r in replies] == list(map(str, range(8)))
        assert (await manual).message == "manual"
        assert not coach.device.locked() and not coach.automatic_slots.locked()
        request.is_disconnected.return_value = True
        try:
            await cue("gone")
        except HTTPException as err:
            assert err.status_code == 499 and "gone" not in order
        else:
            raise AssertionError("disconnected request ran inference")


async def check_busy_nudge():
    request = AsyncMock()
    request.is_disconnected.return_value = False
    req = AgentTriggerRequest(kind="speech_rate", payload={"wpm": 220})
    assert not local.measured_options(AgentTriggerRequest(kind="content", payload={"segment": "질문"}))
    assert not local.measured_options(AgentTriggerRequest(kind="speech_rate", payload={"wpm": "unknown"}))
    assert not local.measured_options(AgentTriggerRequest(kind="speech_rate", payload={"wpm": 135}))
    with patch.object(local, "structured", return_value=local.Choice(pick="b")):
        result = await local.select_nudge(req)
        assert result.evidence["source"] == "model_selection"
        assert result.message == local.measured_options(req)[1]
    with patch.object(coach, "PROVIDER", "ollama"), patch.object(coach, "device", asyncio.Lock()), \
            patch.object(coach, "NUDGE_DEADLINE", 0.01):
        async with coach.device:
            result = await coach.agent_feedback(req, request)
            assert result.evidence == {"source": "rule", "reason": "busy"}
            assert result.message.startswith("기본 연습 안내")
            assert not coach.automatic_slots.locked()
        with patch.object(local, "respond", return_value=coach.AgentFeedbackResponse(message="복구")):
            assert (await coach.agent_feedback(req, request)).message == "복구"


asyncio.run(check_busy_nudge())
print("PASS model selection, labeled busy guidance, no invented answers, recovery")
asyncio.run(check_queue())
print("PASS eight isolated automatic cues, bounded overflow, manual access, cancellation and disconnect")
asyncio.run(check_pace())
print("PASS automatic coaching uses pace labels without repeating numerical WPM")
asyncio.run(check_lookup())
print("PASS bounded session lookup retry, outage and access denial")
asyncio.run(check(False))
asyncio.run(check(True))
print("PASS retain signals and infer only with a live listener")
