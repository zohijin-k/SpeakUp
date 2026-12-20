"""Exercise DB timeout recovery without opening a database or a browser."""
import asyncio
import sys
from pathlib import Path
from unittest.mock import AsyncMock, patch

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / "services/audio-pipeline/app"), str(ROOT)]
from fastapi import Request  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from psycopg.errors import ConnectionTimeout  # noqa: E402

with patch("stt.STT"), patch("fastapi.staticfiles.StaticFiles"):
    from main import guard


async def test_lookup():
    for results, status in [
        ([ConnectionTimeout(), {"id": "qa"}], 200),
        ([ConnectionTimeout(), ConnectionTimeout()], 503),
        ([None], 401),
    ]:
        request = Request({"type": "http", "method": "GET", "path": "/api/auth/me", "headers": []})
        handler = AsyncMock(return_value=JSONResponse({}))
        with patch("main.identity", side_effect=results) as lookup:
            response = await guard(request, handler)
            assert lookup.call_count == len(results)
        assert response.status_code == status
        assert handler.await_count == int(status == 200)
        if status == 200:
            assert request.state.uid == "qa"
        else:
            assert not hasattr(request.state, "uid")


asyncio.run(test_lookup())
print("PASS temporary database timeout, database unavailable and signed out")
