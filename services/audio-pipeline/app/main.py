"""The web server: static pages, sign-in checks and the API routes.

Each module in routes/ holds the endpoints of one area. Helpers they share are in common.py.
"""
import psycopg
import uploads
from common import COOKIE, same_origin
from db import DatabaseUnavailable, identity, init_db
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from routes import auth, coaching, exams, health, recordings, sessions
from starlette.concurrency import run_in_threadpool

app = FastAPI(title="Presentation Coach Audio Pipeline")


@app.on_event("startup")
async def startup() -> None:
    try:
        init_db()
    except Exception as e:
        # The media/STT pipeline can still run without DB during local debugging.
        print(f"[db] init skipped: {type(e).__name__}: {e}", flush=True)


@app.middleware("http")
async def guard(request: Request, call_next):
    if request.method != "GET" and not same_origin(request):
        return JSONResponse({"error": "origin"}, 403)
    path = request.url.path
    if path.startswith(("/api/", "/session/", "/analyze", "/transcribe", "/convert/")):
        if path not in ("/api/auth/signup", "/api/auth/login", "/api/auth/logout", "/api/health/db",
                        "/api/health/ready"):
            # Only repeat the read-only login lookup. Never replay the user's request.
            token = request.cookies.get(COOKIE)
            try:
                try:
                    user = await run_in_threadpool(identity, token)
                except psycopg.errors.ConnectionTimeout:
                    user = await run_in_threadpool(identity, token)
            except (DatabaseUnavailable, psycopg.OperationalError):
                return JSONResponse({"error": "로그인 정보를 확인할 수 없습니다. 잠시 뒤 다시 시도하세요."},
                                    503, headers={"Cache-Control": "no-store", "Retry-After": "5"})
            if not user:
                return JSONResponse({"error": "login required"}, 401)
            request.state.uid = user["id"]
            request.state.user = user
        refused = uploads.refusal(request)
        if refused:
            message, status = refused
            return JSONResponse({"error": message}, status, headers={"Cache-Control": "no-store"})
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response
    return await call_next(request)


for area in (health, auth, sessions, coaching, exams, recordings):
    app.include_router(area.router)
# Last: the site answers every path the API does not.
app.mount("/", StaticFiles(directory="static", html=True), name="static")
