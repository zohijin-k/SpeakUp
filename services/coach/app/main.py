"""One bounded queue for the shared local inference device. Rules never queue."""

import asyncio
import os

import httpx
from fastapi import FastAPI, HTTPException, Request

from packages.schema import (
    ComprehensiveReport,
    LiveHudResponse,
    SessionBundle,
    SignalWindow,
)

from . import answer, evaluation, interview, llm, local, story
from .agent import AgentFeedbackResponse, AgentTriggerRequest, generate_agent_feedback
from .llm import PROVIDER, provider_info
from .rules import evaluate as evaluate_window

app = FastAPI(title="Presentation Coach")
device = asyncio.Lock()
# Count running and waiting automatic cues together. Keep the device serial
# and include queueing in the existing deadline so stale cues expire.
automatic_slots = asyncio.BoundedSemaphore(8)
NUDGE_DEADLINE = 10


@app.get("/healthz")
async def healthz():
    return {"ok": True, **provider_info()}


@app.get("/readyz")
async def readyz():
    """Is the configured model usable, not just this process alive? Generates nothing."""
    info = provider_info()
    if PROVIDER != "ollama":
        # Hosted providers are optional. Never spend a paid call on a health check.
        key = {"claude": "ANTHROPIC_API_KEY", "jeonbuk": "JEONBUK_API_KEY"}.get(PROVIDER, "GOOGLE_API_KEY")
        return {"ok": True, **info} if os.environ.get(key) else {"ok": False, **info, "reason": "key missing"}
    root = llm.OLLAMA_BASE_URL.rstrip("/").removesuffix("/v1")
    info["address"] = httpx.URL(root).netloc.decode()
    del info["base_url"]
    try:
        async with httpx.AsyncClient(timeout=3, trust_env=False) as client:
            names = [m["name"] for m in (await client.get(root + "/api/tags")).raise_for_status().json()["models"]]
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        return {"ok": False, **info, "reason": "unreachable"}
    if llm.OLLAMA_MODEL not in names and llm.OLLAMA_MODEL + ":latest" not in names:
        return {"ok": False, **info, "reason": "model missing"}
    return {"ok": True, **info}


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
        print("inference failure", "timeout", provider_info().get("model"), flush=True)
        raise HTTPException(504, "model timeout")
    except HTTPException:
        raise
    except Exception as exc:
        # Operator-facing cause. A 404 from Ollama means the configured model is not installed.
        code = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else ""
        print("inference failure", type(exc).__name__, code, provider_info().get("model"), flush=True)
        raise HTTPException(
            502, "model unavailable" if isinstance(exc, httpx.HTTPError) else "invalid model output"
        )


@app.post("/comprehensive", response_model=ComprehensiveReport)
async def comprehensive(bundle: SessionBundle, request: Request):
    return await infer(request, bundle, evaluation.evaluate, None, 210)


@app.post("/interview-questions", response_model=interview.InterviewResponse)
async def interview_questions(req: interview.InterviewRequest, request: Request):
    # A résumé stays on the local model whatever LLM_PROVIDER says.
    return await infer(request, req, interview.generate, None, 150)


@app.post("/answer-review", response_model=answer.Review)
async def answer_review(req: answer.ReviewRequest, request: Request):
    return await infer(request, req, answer.review, None, 120)


@app.post("/story-review", response_model=answer.Review)
async def story_review(req: story.StoryRequest, request: Request):
    return await infer(request, req, story.review, None, 120)


@app.post("/agent-feedback", response_model=AgentFeedbackResponse)
async def agent_feedback(req: AgentTriggerRequest, request: Request):
    if req.payload.get("manual") is not True:
        if automatic_slots.locked():
            raise HTTPException(429, "busy")
        async with automatic_slots:
            options = local.measured_options(req) if PROVIDER == "ollama" and device.locked() else None
            if options:
                # Only measured nudges have a safe non-generative fallback.
                # Free speech and direct questions always require a real reply.
                try:
                    async with asyncio.timeout(NUDGE_DEADLINE):
                        return await infer(request, req, local.select_nudge, None, 20)
                except TimeoutError:
                    if await request.is_disconnected():
                        raise HTTPException(499)
                    return AgentFeedbackResponse(
                        message="기본 연습 안내 · " + options[0], tone="nudge",
                        evidence={"source": "rule", "reason": "busy"},
                    )
            return await infer(request, req, local.respond, generate_agent_feedback, 20)
    result = await infer(request, req, local.respond, generate_agent_feedback, 100)
    if not result.message:
        raise HTTPException(502, "empty answer")
    return result
