"""Mock interviews retain report signals and skip real-time inference."""
import asyncio
import sys
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
from fastapi import WebSocketDisconnect

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
from services.aggregator.app import main  # noqa: E402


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


asyncio.run(check(False))
asyncio.run(check(True))
print("PASS retain signals and infer only with a live listener")
