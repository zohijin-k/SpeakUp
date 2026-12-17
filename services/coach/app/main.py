"""One bounded queue for the shared local inference device. Rules never queue."""

import asyncio

import httpx
from fastapi import FastAPI, HTTPException, Request

from packages.schema import (
    ComprehensiveReport,
    LiveHudResponse,
    SessionBundle,
    SignalWindow,
)

from . import evaluation, local
from .agent import AgentFeedbackResponse, AgentTriggerRequest, generate_agent_feedback
from .llm import PROVIDER, provider_info
from .rules import evaluate as evaluate_window

app = FastAPI(title="Presentation Coach")
device = asyncio.Lock()


@app.get("/healthz")
async def healthz():
    return {"ok": True, **provider_info()}


@app.post("/live", response_model=LiveHudResponse)
async def live(window: SignalWindow):
    return evaluate_window(window)


async def infer(request, value, local_fn, other_fn, timeout):
    try:
        async with asyncio.timeout(timeout):
            async with device:
                if await request.is_disconnected():
                    raise HTTPException(499)
                if PROVIDER == "ollama" or other_fn is None:
                    return await local_fn(value)
                return await asyncio.to_thread(other_fn, value)
    except (TimeoutError, httpx.TimeoutException):
        raise HTTPException(504, "model timeout")
    except HTTPException:
        raise
    except Exception as exc:
        print("inference failure", type(exc).__name__, flush=True)
        raise HTTPException(
            502, "model unavailable" if isinstance(exc, httpx.HTTPError) else "invalid model output"
        )


@app.post("/comprehensive", response_model=ComprehensiveReport)
async def comprehensive(bundle: SessionBundle, request: Request):
    return await infer(request, bundle, evaluation.evaluate, None, 210)


@app.post("/agent-feedback", response_model=AgentFeedbackResponse)
async def agent_feedback(req: AgentTriggerRequest, request: Request):
    manual = req.payload.get("manual") is True
    if not manual and device.locked():
        raise HTTPException(429, "busy")
    result = await infer(request, req, local.respond, generate_agent_feedback, 100 if manual else 20)
    if manual and not result.message:
        raise HTTPException(502, "empty answer")
    return result
