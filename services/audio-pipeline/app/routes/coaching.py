"""Interview questions, reviews and live coaching, passed on to the coach and the aggregator."""
import asyncio

import httpx
import interview
import websockets
from common import AGG, COACH, COOKIE, json_payload, require_owner, same_origin
from db import identity, owned
from fastapi import APIRouter, File, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

router = APIRouter()


async def ask_coach(request: Request, path: str, data: dict, timeout: float) -> httpx.Response:
    """Ask the coach, and hang up on it when the learner hangs up on us.

    The coach drops a queued request only if its own caller has gone. Its caller is this server, so
    waiting for an answer nobody will read would keep the shared model busy. The JSON body must
    already be read: after it, the next message can only be the disconnect.
    """
    async def learner_left():
        while (await request.receive())["type"] != "http.disconnect":
            pass

    async with httpx.AsyncClient(timeout=timeout) as client:
        answer = asyncio.create_task(client.post(COACH + path, json=data))
        left = asyncio.create_task(learner_left())
        try:
            await asyncio.wait((answer, left), return_when=asyncio.FIRST_COMPLETED)
            if not answer.done():
                raise HTTPException(499)
            return answer.result()
        finally:
            for task in (answer, left):
                task.cancel()
            await asyncio.gather(answer, left, return_exceptions=True)


@router.post("/api/interview/resume")
def interview_resume(file: UploadFile = File(...)):
    """PDF to text for the learner to check. Neither is kept."""
    try:
        return interview.read_resume(file.file.read(interview.MAX_BYTES + 1))
    except interview.UnreadableResume as error:
        raise HTTPException(422, str(error))


@router.post("/api/interview/{action}")
async def interview_model(action: str, request: Request):
    """"questions" writes them from a résumé, "review" looks for evidence in one answer, "story" in a free talk or a presentation."""
    path = {"questions": "/interview-questions", "review": "/answer-review", "story": "/story-review"}.get(action)
    if not path:
        raise HTTPException(404)
    data = await json_payload(request)
    try:
        r = await ask_coach(request, path, data, 160)
    except httpx.HTTPError:
        raise HTTPException(502, "service unavailable")
    if r.status_code != 200:
        # A validation answer repeats its input. Never send a résumé back through an error.
        raise HTTPException(400 if r.status_code == 422 else r.status_code, action + " unavailable")
    return r.json()


@router.post("/session/{action}")
@router.post("/api/coach/{action}")
async def gateway(action: str, request: Request):
    data = await json_payload(request)
    await run_in_threadpool(require_owner, request, data.get("session_id"))
    try:
        if action == "agent-feedback":
            r = await ask_coach(request, "/agent-feedback", data, 260)
        elif action in ("start", "end"):
            # Never tied to the learner's connection: a report must be saved even if the page is closed.
            async with httpx.AsyncClient(timeout=260) as client:
                r = await client.post(AGG + "/session/" + action, json=data,
                                      cookies={COOKIE: request.cookies[COOKIE]})
        else:
            raise HTTPException(404)
        return JSONResponse(r.json(), r.status_code)
    except (httpx.HTTPError, ValueError):
        raise HTTPException(502, "service unavailable")


@router.websocket("/ws/{channel}")
async def relay(ws: WebSocket, channel: str):
    token = ws.cookies.get(COOKIE)
    sid = ws.query_params.get("session_id")
    user = await run_in_threadpool(identity, token)
    if (
        not same_origin(ws)
        or channel not in ("signals", "hud")
        or not user
        or not await run_in_threadpool(owned, user["id"], sid)
    ):
        return await ws.close()
    url = AGG.replace("http", "ws", 1) + "/ws/" + channel + "?" + str(ws.query_params)
    try:
        async with websockets.connect(url, additional_headers={"Cookie": f"{COOKIE}={token}"}) as upstream:
            await ws.accept()

            async def send():
                async for msg in ws.iter_text():
                    await upstream.send(msg)

            async def receive():
                async for msg in upstream:
                    await ws.send_text(msg)

            async def validate():
                while True:
                    await asyncio.sleep(2)
                    if not await run_in_threadpool(identity, token):
                        return

            tasks = [asyncio.create_task(f()) for f in (send, receive, validate)]
            try:
                await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            finally:
                for task in tasks:
                    task.cancel()
                await asyncio.gather(*tasks, return_exceptions=True)
    except (OSError, websockets.WebSocketException):
        pass
    try:
        await ws.close()
    except (RuntimeError, WebSocketDisconnect):
        pass
