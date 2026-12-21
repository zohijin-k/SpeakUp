"""Single-worker realtime registry. Each attempt freezes its inputs at finalization."""

import asyncio
import os
import re
import time
from dataclasses import dataclass, field

import httpx
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect

from packages.schema import (
    ProsodyFrame,
    SessionBundle,
    SttSegment,
    VisionFrame,
)

from packages.schema.grounding import catalog, verify
from .events import build_bundle
from .session import Session
from .windowing import WindowingState, close_window

app = FastAPI(title="Presentation Coach Aggregator")
AUDIO = os.getenv("AUDIO_URL", "http://audio:8000")
COACH = os.getenv("COACH_URL", "http://coach:8002")


@dataclass
class Attempt:
    session: Session
    mode: str = "legacy"
    windows: WindowingState = field(default_factory=WindowingState)
    listeners: set = field(default_factory=set)
    bundle: SessionBundle | None = None
    task: asyncio.Task | None = None
    result: dict | None = None
    failure: str | None = None


attempts = {}


async def identify(request, data):
    sid = data.get("session_id", "")
    attempt = data.get("attempt", "default")
    if not all(isinstance(k, str) and re.fullmatch(r"[a-zA-Z0-9_-]{1,120}", k) for k in (sid, attempt)):
        raise HTTPException(400, "invalid id")
    # Retry only the read-only owner lookup, within the browser's 10 s start deadline.
    try:
        async with asyncio.timeout(7), httpx.AsyncClient(timeout=3) as client:
            for retry in (False, True):
                try:
                    r = await client.get(
                        f"{AUDIO}/api/sessions/{sid}", headers={"cookie": request.headers.get("cookie", "")}
                    )
                    break
                except httpx.TimeoutException:
                    if retry:
                        raise
        if r.status_code in (401, 403, 404):
            raise HTTPException(r.status_code, "access denied")
        if r.status_code != 200:
            raise HTTPException(503, "session lookup unavailable")
        payload = r.json()
        owner = payload.get("user_id") if isinstance(payload, dict) else None
        if not isinstance(owner, str) or not owner:
            raise HTTPException(503, "session lookup unavailable")
    except (TimeoutError, httpx.HTTPError, ValueError) as exc:
        raise HTTPException(503, "session lookup unavailable") from exc
    return owner, sid, attempt


@app.post("/session/start")
async def start(request: Request, payload: dict):
    key = await identify(request, payload)
    mode = payload.get("mode", "legacy")
    if mode not in ("legacy", "camera", "avatar", "voice"):
        raise HTTPException(422, "invalid practice mode")
    if key not in attempts:
        goals = payload.get("focus_goals") or []
        attempts[key] = Attempt(
            Session(key[1], time.time(), payload.get("scenario") or "presentation", goals), mode=mode
        )
        asyncio.get_running_loop().call_later(43200, attempts.pop, key, None)
    state = attempts[key]
    if state.mode != mode:
        raise HTTPException(409, "attempt mode locked")
    if state.bundle:
        raise HTTPException(409, "attempt closed")
    return {"ok": True, "session_id": key[1], "attempt": key[2]}


def quantitative(bundle):
    return dict(
        session_id=bundle.session_id,
        accuracy_overall=bundle.accuracy_overall,
        accuracy_per_axis=bundle.accuracy_per_axis,
        quality_buckets=bundle.quality_buckets,
        annotated_moments=bundle.annotated_moments,
        score_timeline=bundle.score_timeline,
        subtitle_segments=bundle.stt_segments,
    )


async def assess(state):
    try:
        async with httpx.AsyncClient(timeout=225) as client:
            r = await client.post(COACH + "/comprehensive", json=state.bundle.model_dump(mode="json"))
        if r.is_success:
            report = verify(state.bundle, r.json())
            state.result = report.model_dump(mode="json") | quantitative(state.bundle)
            state.failure = None
        else:
            state.failure = r.json().get("detail") if r.status_code in (502, 504) else "coach unavailable"
    except (httpx.HTTPError, ValueError, TypeError, AttributeError):
        state.failure = "coach unavailable or invalid response"


@app.post("/session/end")
async def end(request: Request, payload: dict):
    state = attempts.get(await identify(request, payload))
    if state is None:
        raise HTTPException(409, "attempt expired")
    if state.bundle is None:
        s = state.session
        try:
            if "stt_segments" in payload:
                s.stt_segments = [SttSegment(**x) for x in payload["stt_segments"]]
            if "prosody_frames" in payload:
                s.prosody_frames = [ProsodyFrame(**x) for x in payload["prosody_frames"]]
            bundle = build_bundle(s)
            if not any(a.available for a in bundle.accuracy_per_axis):
                raise HTTPException(422, "측정 가능한 음성 또는 영상 신호가 없습니다.")
            state.bundle = bundle
        except (ValueError, TypeError):
            raise HTTPException(422, "invalid signals")
        s.vision_frames.clear()
    base = dict(bundle_event_count=len(state.bundle.events), events=state.bundle.events)
    partial = dict(
        **quantitative(state.bundle),
        rubric=None,
        overall_summary="",
        strengths=[],
        improvements=[],
        training_prescriptions=[],
        evidence_clips=[],
        top_priorities=[],
    )
    evidence = catalog(state.bundle)
    partial["limitations"] = evidence.limits
    if not evidence.choices:
        return dict(**base, report=partial, ai_status="withheld", reason="근거 부족으로 AI 해석을 보류했습니다.")
    if payload.get("prepare") is True:
        return dict(**base, report=partial, ai_status="pending")
    if state.result is None and (not state.task or (state.task.done() and payload.get("retry") is True)):
        state.task = asyncio.create_task(assess(state))
    await asyncio.shield(state.task)
    if state.result:
        return dict(**base, report=state.result, ai_status="complete")
    return dict(**base, ai_status="failed", reason=state.failure, report=partial)


@app.websocket("/ws/{channel}")
async def socket(ws: WebSocket, channel: str):
    try:
        state = attempts.get(await identify(ws, ws.query_params))
    except HTTPException:
        return await ws.close()
    if not state or state.bundle or channel not in ("hud", "signals"):
        return await ws.close()
    await ws.accept()
    try:
        if channel == "hud":
            state.listeners.add(ws)
            while not state.bundle:
                await ws.receive_text()
            return
        s = state.session
        while True:
            msg = await ws.receive_json()
            if state.bundle:
                break
            kind = msg["kind"]
            if kind == "vision":
                if state.mode == "voice":
                    await ws.close(code=1008)
                    break
                frame = VisionFrame(**msg["data"])
                if not frame.tracked:
                    continue
                s.vision_frames.append(frame)
                state.windows.add_vision(frame)
                now = frame.t
            elif kind == "prosody":
                frame = ProsodyFrame(**msg["data"])
                s.prosody_frames.append(frame)
                state.windows.add_prosody(frame)
                now = frame.t_end
            elif kind == "stt":
                frame = SttSegment(**msg["data"])
                s.stt_segments.append(frame)
                state.windows.add_stt(frame)
                now = frame.t_end
            else:
                continue
            closed = state.windows.maybe_close(now)
            # Mock interviews record signals for the final report without a live HUD.
            if closed and state.listeners:
                window = close_window(closed, s.session_id)
                try:
                    async with httpx.AsyncClient(timeout=5) as client:
                        r = await client.post(COACH + "/live", json=window.model_dump(mode="json"))
                        r.raise_for_status()
                    for listener in list(state.listeners):
                        try:
                            await listener.send_json(r.json())
                        except (RuntimeError, WebSocketDisconnect):
                            state.listeners.discard(listener)
                except (httpx.HTTPError, ValueError):
                    continue
    except (WebSocketDisconnect, KeyError, ValueError, TypeError):
        return
    finally:
        state.listeners.discard(ws)


@app.get("/healthz")
async def health():
    return {"ok": True}
