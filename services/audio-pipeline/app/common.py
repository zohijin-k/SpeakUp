"""Request checks and responses shared by the routes."""
import os
from urllib.parse import urlsplit

import psycopg
from db import DatabaseUnavailable, owned, rotate_token
from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse

COOKIE = "speakup_session"
AGG = os.getenv("AGGREGATOR_URL", "http://aggregator:8001")
COACH = os.getenv("COACH_URL", "http://coach:8002")


def require_text(payload: dict, key: str, label: str) -> str:
    value = str(payload.get(key) or "").strip()
    if not value:
        raise HTTPException(status_code=400, detail=f"{label} is required")
    return value


async def json_payload(request: Request) -> dict:
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="invalid JSON")
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="JSON object required")
    return payload


def db_error(error: Exception) -> JSONResponse:
    if isinstance(error, DatabaseUnavailable):
        return JSONResponse({"error": str(error)}, status_code=503)
    if isinstance(error, psycopg.errors.UniqueViolation):
        return JSONResponse({"error": "already exists"}, status_code=409)
    if isinstance(error, PermissionError):
        return JSONResponse({"error": "forbidden"}, status_code=403)
    return JSONResponse({"error": "database error"}, status_code=500)


def same_origin(request):
    origin = request.headers.get("origin")
    return not origin or urlsplit(origin).netloc == request.headers.get("host")


def require_owner(request, sid):
    if not sid or not owned(request.state.uid, sid):
        raise HTTPException(403, "forbidden")


def signed_in(request, user):
    token = rotate_token(request.cookies.get(COOKIE, ""), user["id"])
    response = JSONResponse({"user": user})
    response.set_cookie(
        COOKIE,
        token,
        max_age=43200,
        httponly=True,
        samesite="strict",
        secure=request.url.scheme == "https" or os.getenv("COOKIE_SECURE") == "1",
    )
    return response
