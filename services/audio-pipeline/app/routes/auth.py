"""Accounts and sign-in."""
from attempts import Attempts
from common import COOKIE, db_error, json_payload, require_text, signed_in
from db import authenticate_user, create_user, rotate_token, update_display_name
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

router = APIRouter()
# New accounts only. Accounts made with a shorter password can still sign in.
MIN_PASSWORD = 8
login_attempts = Attempts()


@router.get("/api/auth/me")
def me(request: Request):
    return {"user": request.state.user}


def _display_name(value: object) -> str:
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= 40:
        raise HTTPException(400, "이름은 1~40자로 입력해 주세요.")
    return value.strip()


@router.patch("/api/auth/me")
async def rename_me(request: Request):
    payload = await json_payload(request)
    name = _display_name(payload.get("display_name"))
    try:
        return {"user": await run_in_threadpool(update_display_name, request.state.uid, name)}
    except Exception as e:
        return db_error(e)


@router.post("/api/auth/logout")
def logout(request: Request):
    rotate_token(request.cookies.get(COOKIE, ""))
    response = JSONResponse({"ok": True})
    response.delete_cookie(COOKIE)
    return response


@router.post("/api/auth/signup")
async def signup(request: Request):
    payload = await json_payload(request)
    email = require_text(payload, "email", "email")
    password = require_text(payload, "password", "password")
    display_name = _display_name(payload.get("display_name") or email.split("@")[0][:40])
    if len(password) < MIN_PASSWORD:
        raise HTTPException(status_code=400, detail=f"비밀번호는 {MIN_PASSWORD}자 이상으로 입력해 주세요.")
    try:
        user = await run_in_threadpool(create_user, email, password, display_name)
        return await run_in_threadpool(signed_in, request, user)
    except Exception as e:
        return db_error(e)


@router.post("/api/auth/login")
async def login(request: Request):
    payload = await json_payload(request)
    email = require_text(payload, "email", "email")
    password = require_text(payload, "password", "password")
    key = (request.client.host if request.client else "", email.lower())
    wait = login_attempts.wait(key)
    if wait:
        return JSONResponse({"error": "로그인 시도가 너무 많습니다. 잠시 뒤 다시 시도하세요."},
                            429, headers={"Retry-After": str(wait)})
    try:
        user = await run_in_threadpool(authenticate_user, email, password)
    except Exception as e:
        return db_error(e)
    if not user:
        login_attempts.fail(key)
        raise HTTPException(status_code=401, detail="invalid email or password")
    login_attempts.clear(key)
    return await run_in_threadpool(signed_in, request, user)
