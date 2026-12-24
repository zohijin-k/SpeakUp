"""A learner who leaves must not keep the shared model busy. No database or model.

  python -m unittest discover -s services/audio-pipeline/tests
"""
import asyncio
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app"))
sys.modules.setdefault("stt", MagicMock())
sys.modules.setdefault("prosody", MagicMock())
with patch("fastapi.staticfiles.StaticFiles"):
    import main
import common  # noqa: E402
from routes import coaching  # noqa: E402


class Upstream:
    """Coach stand-in on a real socket. It answers only when told to and notes whether the caller hung up."""

    async def __aenter__(self):
        self.asked, self.reply, self.dropped = asyncio.Event(), asyncio.Event(), asyncio.Event()
        self.server = await asyncio.start_server(self.serve, "127.0.0.1", 0)
        self.url = "http://127.0.0.1:%d" % self.server.sockets[0].getsockname()[1]
        return self

    async def __aexit__(self, *_):
        self.server.close()

    async def serve(self, reader, writer):
        head = (await reader.readuntil(b"\r\n\r\n")).decode().lower()
        await reader.readexactly(int(head.split("content-length:")[1].split("\r\n")[0]))
        self.asked.set()
        reply, closed = asyncio.create_task(self.reply.wait()), asyncio.create_task(reader.read())
        await asyncio.wait((reply, closed), return_when=asyncio.FIRST_COMPLETED)
        if closed.done():
            self.dropped.set()
        else:
            writer.write(b"HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: 11\r\n\r\n{\"ok\":true}")
            await writer.drain()
        reply.cancel()
        writer.close()


class DisconnectTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        for target in (patch.object(main, "identity", return_value={"id": "qa"}),
                       patch.object(common, "owned", return_value=True)):
            target.start()
            self.addCleanup(target.stop)

    async def call(self, path, leave):
        """Send one request through the whole app, sign-in middleware included."""
        body, sent = json.dumps({"session_id": "s", "payload": {}}).encode(), []
        messages = [{"type": "http.request", "body": body, "more_body": False}]

        async def receive():
            if messages:
                return messages.pop()
            await leave.wait()
            return {"type": "http.disconnect"}

        async def send(message):
            sent.append(message)

        await main.app({
            "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "POST",
            "scheme": "http", "path": path, "raw_path": path.encode(), "query_string": b"", "root_path": "",
            "headers": [(b"host", b"t"), (b"content-type", b"application/json"),
                        (b"cookie", (common.COOKIE + "=x").encode())],
            "client": ("t", 1), "server": ("t", 80),
        }, receive, send)
        return next((m["status"] for m in sent if m["type"] == "http.response.start"), None)

    async def test_leaving_closes_the_coach_request(self):
        for path in ("/api/coach/agent-feedback", "/api/interview/questions", "/api/interview/review",
                     "/api/interview/story"):
            with self.subTest(path):
                async with Upstream() as coach:
                    with patch.object(coaching, "COACH", coach.url):
                        leave = asyncio.Event()
                        call = asyncio.create_task(self.call(path, leave))
                        await asyncio.wait_for(coach.asked.wait(), 5)
                        leave.set()
                        try:
                            await asyncio.wait_for(coach.dropped.wait(), 3)
                        finally:
                            coach.reply.set()
                            await asyncio.wait_for(call, 5)

    async def test_staying_gets_the_answer(self):
        async with Upstream() as coach:
            with patch.object(coaching, "COACH", coach.url):
                coach.reply.set()
                self.assertEqual(await self.call("/api/coach/agent-feedback", asyncio.Event()), 200)
                self.assertFalse(coach.dropped.is_set())

    async def test_ending_a_session_survives_a_closed_page(self):
        async with Upstream() as aggregator:
            with patch.object(coaching, "AGG", aggregator.url):
                leave = asyncio.Event()
                call = asyncio.create_task(self.call("/session/end", leave))
                await asyncio.wait_for(aggregator.asked.wait(), 5)
                leave.set()
                await asyncio.sleep(0.3)
                self.assertFalse(aggregator.dropped.is_set())
                aggregator.reply.set()
                await asyncio.wait_for(call, 5)


if __name__ == "__main__":
    unittest.main()
