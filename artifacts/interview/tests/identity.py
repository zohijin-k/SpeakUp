"""Exercise DB timeout recovery without opening a database or a browser."""
import asyncio
import sys
from contextlib import ExitStack
from pathlib import Path
from threading import get_ident
from unittest.mock import AsyncMock, MagicMock, patch

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / "services/audio-pipeline/app"), str(ROOT)]
from fastapi import Request  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from psycopg.errors import ConnectionTimeout  # noqa: E402

# Neither the speech model nor librosa is used here.
sys.modules["prosody"] = MagicMock()
with patch("stt.STT"), patch("fastapi.staticfiles.StaticFiles"):
    import main
    from routes import auth, sessions


async def test_lookup():
    for results, status in [
        ([ConnectionTimeout(), {"id": "qa"}], 200),
        ([ConnectionTimeout(), ConnectionTimeout()], 503),
        ([None], 401),
    ]:
        request = Request({"type": "http", "method": "GET", "path": "/api/auth/me", "headers": []})
        handler = AsyncMock(return_value=JSONResponse({}))
        with patch("main.identity", side_effect=results) as lookup:
            response = await main.guard(request, handler)
            assert lookup.call_count == len(results)
        assert response.status_code == status
        assert handler.await_count == int(status == 200)
        if status == 200:
            assert request.state.uid == "qa"
        else:
            assert not hasattr(request.state, "uid")


async def test_storage_threads():
    """A slow DB call must not stall recording WebSockets on the same event loop."""
    loop_thread = get_ident()

    async def receive():
        return {"type": "http.request", "body": (
            b'{"title":"demo","scenario":"presentation","role":"user","content":"demo",'
            b'"email":"qa@example.test","password":"test-only"}'
        )}

    for handler, args, kwargs, expected in [
        (auth.signup, (), {}, ["create_user", "signed_in"]),
        (auth.login, (), {}, ["authenticate_user", "signed_in"]),
        (sessions.api_list_sessions, (), {}, ["list_sessions"]),
        (sessions.api_create_session, (), {"request_id": None}, ["upsert_session"]),
        (sessions.api_update_session, ("demo",), {}, ["require_owner", "upsert_session"]),
        (sessions.api_list_messages, ("demo",), {}, ["require_owner", "list_messages"]),
        (sessions.api_save_message, ("demo",), {}, ["require_owner", "save_message"]),
    ]:
        request = Request({"type": "http", "headers": []}, receive)
        request.state.uid = "qa"
        calls = []

        def record(name):
            def run(*args, **kwargs):
                calls.append((name, get_ident() != loop_thread))
                return {"id": "qa"}
            return run

        with ExitStack() as stack:
            for name in expected:
                stack.enter_context(patch.object(sys.modules[handler.__module__], name, record(name)))
            await handler(*args, request, **kwargs)
        assert calls == [(name, True) for name in expected], (handler.__name__, calls)


asyncio.run(test_lookup())
print("PASS temporary database timeout, database unavailable and signed out")
asyncio.run(test_storage_threads())
print("PASS login, session and message storage stays off the event loop")
