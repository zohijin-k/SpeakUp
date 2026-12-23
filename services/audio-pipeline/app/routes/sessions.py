"""Practice sessions and their messages."""
from uuid import UUID

import interview
from common import db_error, json_payload, require_owner, require_text
from db import clear_interview, list_messages, list_sessions, save_message, session_setup, upsert_session
from fastapi import APIRouter, Header, HTTPException, Request
from starlette.concurrency import run_in_threadpool

router = APIRouter()


@router.get("/api/sessions/{session_id}")
def access(session_id: str, request: Request):
    require_owner(request, session_id)
    return {"user_id": request.state.uid, **session_setup(session_id)}


@router.delete("/api/sessions/{session_id}/interview")
def forget_interview(session_id: str, request: Request):
    require_owner(request, session_id)
    clear_interview(session_id)
    return {"ok": True}


def _with_interview(payload: dict) -> dict:
    try:
        payload["interview"] = interview.stored(payload.get("interview"))
    except ValueError:
        raise HTTPException(400, "invalid interview")
    return payload


@router.get("/api/sessions")
async def api_list_sessions(request: Request, user_id: str | None = None):
    if user_id and request.state.uid != user_id:
        raise HTTPException(403)
    user_id = request.state.uid
    try:
        return {"sessions": await run_in_threadpool(list_sessions, user_id)}
    except Exception as e:
        return db_error(e)


@router.post("/api/sessions")
async def api_create_session(
    request: Request, request_id: UUID | None = Header(default=None, alias="Idempotency-Key")
):
    payload = await json_payload(request)
    if request_id is not None and payload.get("id"):
        raise HTTPException(400, "Idempotency-Key is only for new sessions")
    if payload.get("user_id", request.state.uid) != request.state.uid:
        raise HTTPException(403)
    payload["user_id"] = request.state.uid
    for key in ("user_id", "title", "scenario"):
        require_text(payload, key, key)
    _with_interview(payload)
    try:
        return {"session": await run_in_threadpool(upsert_session, payload, request_id)}
    except Exception as e:
        return db_error(e)


@router.patch("/api/sessions/{session_id}")
async def api_update_session(session_id: str, request: Request):
    payload = await json_payload(request)
    await run_in_threadpool(require_owner, request, session_id)
    payload["id"] = session_id
    if payload.get("user_id", request.state.uid) != request.state.uid:
        raise HTTPException(403)
    payload["user_id"] = request.state.uid
    for key in ("user_id", "title", "scenario"):
        require_text(payload, key, key)
    _with_interview(payload)
    try:
        return {"session": await run_in_threadpool(upsert_session, payload)}
    except Exception as e:
        return db_error(e)


@router.get("/api/sessions/{session_id}/messages")
async def api_list_messages(session_id: str, request: Request):
    await run_in_threadpool(require_owner, request, session_id)
    try:
        return {"messages": await run_in_threadpool(list_messages, session_id)}
    except Exception as e:
        return db_error(e)


@router.post("/api/sessions/{session_id}/messages")
async def api_save_message(session_id: str, request: Request):
    payload = await json_payload(request)
    await run_in_threadpool(require_owner, request, session_id)
    role = require_text(payload, "role", "role")
    content = require_text(payload, "content", "content")
    t = payload.get("t")
    numeric_t = float(t) if isinstance(t, (int, float)) else None
    try:
        return {
            "message": await run_in_threadpool(
                save_message,
                session_id=session_id,
                role=role,
                content=content,
                t=numeric_t,
                metadata=payload.get("metadata") if isinstance(payload.get("metadata"), dict) else {},
            )
        }
    except Exception as e:
        return db_error(e)
