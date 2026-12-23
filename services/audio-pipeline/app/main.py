"""Audio analysis server — STT + prosody (librosa).

Endpoints:
  POST /transcribe — legacy PoC, raw STT result (kept for ad-hoc testing).
  POST /analyze    — full pipeline: webm → ffmpeg → wav → STT + prosody per segment.
                     Returns SessionBundle-compatible payload for the aggregator.

The avatar/practice flow uses /analyze at session end and forwards the result into
aggregator /session/end body.
"""

import asyncio
from concurrent.futures import ThreadPoolExecutor
import os
import re
import secrets
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID

import httpx
import psycopg
import websockets
from db import (
    DatabaseUnavailable,
    authenticate_user,
    clear_interview,
    create_user,
    identity,
    init_db,
    list_messages,
    session_setup,
    list_sessions,
    owned,
    rotate_token,
    save_message,
    update_display_name,
    upsert_session,
)
from fastapi import (
    FastAPI,
    File,
    Form,
    Header,
    HTTPException,
    Request,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
import english
import interview
import toeic
import opic
import uploads
from attempts import Attempts
from prosody import analyze_prosody
from starlette.background import BackgroundTask
from starlette.concurrency import run_in_threadpool
from stt import STT

app = FastAPI(title="Presentation Coach Audio Pipeline")

stt = STT(
    model_name=os.environ.get("WHISPER_MODEL", "large-v3"),
    device=os.environ.get("WHISPER_DEVICE", "auto"),
    compute_type=os.environ.get("WHISPER_COMPUTE_TYPE", "auto"),
    provider=os.environ.get("STT_PROVIDER", "local"),
    jeonbuk_model=os.environ.get("JEONBUK_STT_MODEL", "cohere-transcribe"),
    jeonbuk_base_url=os.environ.get("JEONBUK_BASE_URL", "https://ai.jb.go.kr/student-api/v1"),
    jeonbuk_api_key=os.environ.get("JEONBUK_API_KEY"),
    korean_model=os.environ.get("WHISPER_KO_MODEL"),
)


@app.on_event("startup")
async def startup() -> None:
    try:
        init_db()
    except Exception as e:
        # The media/STT pipeline can still run without DB during local debugging.
        print(f"[db] init skipped: {type(e).__name__}: {e}", flush=True)


def _require_text(payload: dict, key: str, label: str) -> str:
    value = str(payload.get(key) or "").strip()
    if not value:
        raise HTTPException(status_code=400, detail=f"{label} is required")
    return value


async def _json_payload(request: Request) -> dict:
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="invalid JSON")
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="JSON object required")
    return payload


def _db_error_response(error: Exception) -> JSONResponse:
    if isinstance(error, DatabaseUnavailable):
        return JSONResponse({"error": str(error)}, status_code=503)
    if isinstance(error, psycopg.errors.UniqueViolation):
        return JSONResponse({"error": "already exists"}, status_code=409)
    if isinstance(error, PermissionError):
        return JSONResponse({"error": "forbidden"}, status_code=403)
    return JSONResponse({"error": "database error"}, status_code=500)


def _webm_to_wav(src: str, dst: str) -> None:
    """16kHz mono WAV — what both faster-whisper and librosa want. ffmpeg is
    already in the container (Dockerfile installs ffmpeg + libsndfile1)."""
    uploads.ffmpeg("-i", src, "-map", "0:a:0", "-ar", "16000", "-ac", "1", dst)


def _video_to_mp4(src: str, dst: str) -> None:
    """Convert a browser-recorded video into a broadly shareable MP4 file."""
    uploads.ffmpeg(
        "-i", src,
        "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-movflags", "+faststart",
        dst, timeout=uploads.CONVERT_SECONDS,
    )


def _safe_download_stem(filename: str | None) -> str:
    stem = Path(filename or "speakup-video").stem.strip() or "speakup-video"
    return "".join("_" if c in '\\/:*?"<>|' else c for c in stem)


@app.get("/api/health/db")
async def db_health():
    try:
        init_db()
        return {"ok": True}
    except Exception as e:
        return _db_error_response(e)


COOKIE = "speakup_session"
AGG = os.getenv("AGGREGATOR_URL", "http://aggregator:8001")
COACH = os.getenv("COACH_URL", "http://coach:8002")


@app.get("/api/health/ready")
def ready():
    """A running server is not yet a server that can analyse an answer. Report, as seen
    from this process, each dependency a learner needs before recording. No model is run."""

    def peer(url):
        try:
            return httpx.get(url, trust_env=False, timeout=5).raise_for_status().json()
        except (httpx.HTTPError, ValueError):
            return {"ok": False, "reason": "unreachable"}

    try:
        init_db()
        database = {"ok": True}
    except Exception as error:
        database = {"ok": False, "reason": type(error).__name__}
    local = stt.provider == "local"
    parts = dict(
        database=database,
        ffmpeg={"ok": bool(shutil.which("ffmpeg"))},
        stt=dict(ok=True, provider=stt.provider, model=os.path.basename(stt.model_name.rstrip("/")),
                 **({"korean": os.path.basename(stt.korean_name.rstrip("/")), "device": stt.device, "compute_type": stt.compute_type} if local else {})),
        review=english.reviewer(),
        aggregator=peer(AGG + "/healthz"),
        coach=peer(COACH + "/readyz"),
    )
    ok = lambda *names: all(parts[n].get("ok") is True for n in names)
    # English drills need local Whisper (see /api/english). Only OPIc asks the reviewer model.
    can = dict(
        account=ok("database"),
        toeic=local and ok("database", "ffmpeg"),
        opic=local and ok("database", "ffmpeg", "review"),
        practice=ok("database", "ffmpeg", "aggregator", "coach"),
    )
    return {"ready": all(can.values()), "can": can, **parts}


def same_origin(request):
    origin = request.headers.get("origin")
    return not origin or urlsplit(origin).netloc == request.headers.get("host")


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


@app.get("/api/auth/me")
def me(request: Request):
    return {"user": request.state.user}


def _display_name(value: object) -> str:
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= 40:
        raise HTTPException(400, "이름은 1~40자로 입력해 주세요.")
    return value.strip()


@app.patch("/api/auth/me")
async def rename_me(request: Request):
    payload = await _json_payload(request)
    name = _display_name(payload.get("display_name"))
    try:
        return {"user": await run_in_threadpool(update_display_name, request.state.uid, name)}
    except Exception as e:
        return _db_error_response(e)


@app.post("/api/auth/logout")
def logout(request: Request):
    rotate_token(request.cookies.get(COOKIE, ""))
    response = JSONResponse({"ok": True})
    response.delete_cookie(COOKIE)
    return response


@app.get("/api/sessions/{session_id}")
def access(session_id: str, request: Request):
    require_owner(request, session_id)
    return {"user_id": request.state.uid, **session_setup(session_id)}


@app.delete("/api/sessions/{session_id}/interview")
def forget_interview(session_id: str, request: Request):
    require_owner(request, session_id)
    clear_interview(session_id)
    return {"ok": True}


@app.post("/api/interview/resume")
def interview_resume(file: UploadFile = File(...)):
    """PDF to text for the learner to check. Neither is kept."""
    try:
        return interview.read_resume(file.file.read(interview.MAX_BYTES + 1))
    except interview.UnreadableResume as error:
        raise HTTPException(422, str(error))


@app.post("/api/interview/{action}")
async def interview_model(action: str, request: Request):
    """"questions" writes them from a résumé, "review" looks for evidence in one answer."""
    path = {"questions": "/interview-questions", "review": "/answer-review"}.get(action)
    if not path:
        raise HTTPException(404)
    data = await _json_payload(request)
    try:
        async with httpx.AsyncClient(timeout=160) as client:
            r = await client.post(COACH + path, json=data)
    except httpx.HTTPError:
        raise HTTPException(502, "service unavailable")
    if r.status_code != 200:
        # A validation answer repeats its input. Never send a résumé back through an error.
        raise HTTPException(400 if r.status_code == 422 else r.status_code, action + " unavailable")
    return r.json()


def _with_interview(payload: dict) -> dict:
    try:
        payload["interview"] = interview.stored(payload.get("interview"))
    except ValueError:
        raise HTTPException(400, "invalid interview")
    return payload


@app.post("/session/{action}")
@app.post("/api/coach/{action}")
async def gateway(action: str, request: Request):
    data = await _json_payload(request)
    await run_in_threadpool(require_owner, request, data.get("session_id"))
    if action == "agent-feedback":
        url = COACH + "/agent-feedback"
    elif action in ("start", "end"):
        url = AGG + "/session/" + action
    else:
        raise HTTPException(404)
    try:
        async with httpx.AsyncClient(timeout=260) as client:
            r = await client.post(
                url,
                json=data,
                cookies={COOKIE: request.cookies[COOKIE]} if action != "agent-feedback" else {},
            )
            return JSONResponse(r.json(), r.status_code)
    except (httpx.HTTPError, ValueError):
        raise HTTPException(502, "service unavailable")


@app.websocket("/ws/{channel}")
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


# New accounts only. Accounts made with a shorter password can still sign in.
MIN_PASSWORD = 8
login_attempts = Attempts()


@app.post("/api/auth/signup")
async def signup(request: Request):
    payload = await _json_payload(request)
    email = _require_text(payload, "email", "email")
    password = _require_text(payload, "password", "password")
    display_name = _display_name(payload.get("display_name") or email.split("@")[0][:40])
    if len(password) < MIN_PASSWORD:
        raise HTTPException(status_code=400, detail=f"비밀번호는 {MIN_PASSWORD}자 이상으로 입력해 주세요.")
    try:
        user = await run_in_threadpool(create_user, email, password, display_name)
        return await run_in_threadpool(signed_in, request, user)
    except Exception as e:
        return _db_error_response(e)


@app.post("/api/auth/login")
async def login(request: Request):
    payload = await _json_payload(request)
    email = _require_text(payload, "email", "email")
    password = _require_text(payload, "password", "password")
    key = (request.client.host if request.client else "", email.lower())
    wait = login_attempts.wait(key)
    if wait:
        return JSONResponse({"error": "로그인 시도가 너무 많습니다. 잠시 뒤 다시 시도하세요."},
                            429, headers={"Retry-After": str(wait)})
    try:
        user = await run_in_threadpool(authenticate_user, email, password)
    except Exception as e:
        return _db_error_response(e)
    if not user:
        login_attempts.fail(key)
        raise HTTPException(status_code=401, detail="invalid email or password")
    login_attempts.clear(key)
    return await run_in_threadpool(signed_in, request, user)


@app.get("/api/sessions")
async def api_list_sessions(request: Request, user_id: str | None = None):
    if user_id and request.state.uid != user_id:
        raise HTTPException(403)
    user_id = request.state.uid
    try:
        return {"sessions": await run_in_threadpool(list_sessions, user_id)}
    except Exception as e:
        return _db_error_response(e)


@app.post("/api/sessions")
async def api_create_session(
    request: Request, request_id: UUID | None = Header(default=None, alias="Idempotency-Key")
):
    payload = await _json_payload(request)
    if request_id is not None and payload.get("id"):
        raise HTTPException(400, "Idempotency-Key is only for new sessions")
    if payload.get("user_id", request.state.uid) != request.state.uid:
        raise HTTPException(403)
    payload["user_id"] = request.state.uid
    for key in ("user_id", "title", "scenario"):
        _require_text(payload, key, key)
    _with_interview(payload)
    try:
        return {"session": await run_in_threadpool(upsert_session, payload, request_id)}
    except Exception as e:
        return _db_error_response(e)


@app.patch("/api/sessions/{session_id}")
async def api_update_session(session_id: str, request: Request):
    payload = await _json_payload(request)
    await run_in_threadpool(require_owner, request, session_id)
    payload["id"] = session_id
    if payload.get("user_id", request.state.uid) != request.state.uid:
        raise HTTPException(403)
    payload["user_id"] = request.state.uid
    for key in ("user_id", "title", "scenario"):
        _require_text(payload, key, key)
    _with_interview(payload)
    try:
        return {"session": await run_in_threadpool(upsert_session, payload)}
    except Exception as e:
        return _db_error_response(e)


@app.get("/api/sessions/{session_id}/messages")
async def api_list_messages(session_id: str, request: Request):
    await run_in_threadpool(require_owner, request, session_id)
    try:
        return {"messages": await run_in_threadpool(list_messages, session_id)}
    except Exception as e:
        return _db_error_response(e)


@app.post("/api/sessions/{session_id}/messages")
async def api_save_message(session_id: str, request: Request):
    payload = await _json_payload(request)
    await run_in_threadpool(require_owner, request, session_id)
    role = _require_text(payload, "role", "role")
    content = _require_text(payload, "content", "content")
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
        return _db_error_response(e)


def _to_stt_segments(whisper_segments: list) -> list[dict]:
    """Convert stt.transcribe() segments → packages.schema.SttSegment shape.
    Maps Whisper's {start,end,text,words:[{start,end,word,prob}]} →
    SttSegment {t_start,t_end,text,words:[{t_start,t_end,word,prob}],is_final}."""
    out = []
    for seg in whisper_segments:
        words = [
            {
                "t_start": float(w.get("start", 0.0)),
                "t_end": float(w.get("end", 0.0)),
                "word": str(w.get("word", "")).strip(),
                "prob": float(w.get("prob")) if w.get("prob") is not None else None,
            }
            for w in seg.get("words", [])
        ]
        out.append(
            {
                "t_start": float(seg.get("start", 0.0)),
                "t_end": float(seg.get("end", 0.0)),
                "text": str(seg.get("text", "")).strip(),
                "words": words,
                "is_final": True,
            }
        )
    return out


@app.get("/api/toeic")
def toeic_catalog():
    return list(toeic.BANK.values())


@app.post("/api/toeic/review")
def toeic_review(request: Request, owner: str = Form(...), question: str = Form(...),
                 text: str = Form(..., max_length=6000)):
    """Learner-confirmed transcript only. No acoustic claims, LLM or STT retry."""
    if owner != str(request.state.uid):
        raise HTTPException(403, "account changed")
    if question not in toeic.BANK or not re.search("[a-zA-Z]", text):
        raise HTTPException(422, "invalid prompt or transcript")
    text = text.strip()
    return toeic.assess(question, text, text, {}, [])


@app.get("/api/opic")
def opic_catalog():
    return list(opic.BANK.values())


@app.post("/api/opic/review")
def opic_review(request: Request, owner: str = Form(...), question: str = Form(...),
                text: str = Form(..., max_length=60000)):
    if owner != str(request.state.uid):
        raise HTTPException(403, "account changed")
    if question not in opic.BANK or not re.search("[a-zA-Z]", text):
        raise HTTPException(422, "invalid prompt or transcript")
    return opic.assess(question, text.strip(), text.strip(), {}, [])


@app.get("/api/english")
def english_catalog():
    return english.catalog()


@app.post("/api/english")
def english_answer(request: Request, question: str = Form(...), owner: str = Form(...),
                   audio: UploadFile = File(...)):
    if owner != str(request.state.uid):
        raise HTTPException(403, "account changed")
    interview = question in opic.BANK
    limit = 2700 if interview else 604
    if not interview and question not in english.QUESTIONS and question not in toeic.BANK:
        raise HTTPException(422, "unknown prompt")
    if stt.provider != "local":
        raise HTTPException(503, "local Whisper required")
    if not audio.size or audio.size > (96 if interview else 16) * 1024 * 1024:
        raise HTTPException(413, "invalid audio size")
    with tempfile.TemporaryDirectory() as folder:
        src = Path(folder) / "answer.webm"
        wav = Path(folder) / "answer.wav"
        uploads.save(audio, src)
        try:
            subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-protocol_whitelist",
                            "file,pipe", "-f", "webm", "-i", str(src), "-map", "0:a:0",
                            "-ar", "16000", "-ac", "1", "-t", str(limit + 1), str(wav)],
                           check=True, capture_output=True, timeout=30)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            raise HTTPException(422, "decode failed")
        if wav.stat().st_size > limit * 32000:
            raise HTTPException(413, "answer too long")
        if not interview and question not in toeic.BANK:
            metrics = english.acoustic(str(wav))
            result = stt.transcribe(str(wav), language="en")
            return english.evaluate(question, result, metrics, owner)
        if interview:
            metrics = english.acoustic(str(wav), check_gain=True)
            result = (stt.transcribe(str(wav), language="en") if metrics["volume"] is not None or "_gain" in metrics
                      else {"full_text": "", "segments": []})
        else:
            # Wait for both readers before removing the decoded file.
            with ThreadPoolExecutor(max_workers=1) as pool:
                acoustic = pool.submit(english.acoustic, str(wav), check_gain=True)
                result = stt.transcribe(str(wav), language="en")
                metrics = acoustic.result()
        gain = metrics.pop("_gain", None)
        if gain and (metrics["volume"] is None or metrics["volume"] < -38):
            verified = english.verify_quiet(
                question, result, metrics, opic.assess if interview else toeic.assess,
                lambda: stt.recheck_english(str(wav), gain=gain),
            )
            if verified:
                return verified
            if metrics["volume"] is None:
                result = {"full_text": "", "segments": []}
        if interview:
            return english.evaluate(question, result, metrics, owner, task=opic.assess,
                                    recheck=lambda: stt.recheck_english(str(wav)))
        grade = english.evaluate(question, result, metrics, owner, task=toeic.assess)
        # Limit the extra decode to short answers with isolated weak words.
        weak = len(grade["uncertain"])
        isolated = weak == 1 or (2 <= weak <= 4 and len(grade["words"]) >= 4 * weak)
        if (isolated and grade["review"]["state"] in ("localized", "uncertain")
                and 1 <= metrics["seconds"] <= 15 and grade["task"]["status"] != "checked"):
            try:
                # Keep the original fast confirmation even on dual-model hosts.
                alternate = stt.recheck_english(str(wav))
                checked = toeic.reconcile(question, grade, alternate)
                if checked["task"]["status"] == "checked" or (grade["confidence"] or 0) < 0.8:
                    return checked
                if stt.has_english_verifier:
                    alternate = stt.recheck_english(str(wav), use_verifier=True)
                    checked = toeic.reconcile(question, grade, alternate)
                    if checked["task"]["status"] == "checked":
                        return checked
                wide = stt.recheck_english(str(wav), use_verifier=True, wide=True)
                return toeic.reconcile(question, grade, wide)
            except (RuntimeError, ValueError, OSError):
                return grade
        return grade


@app.post("/api/english/retry")
def retry_english(request: Request, question: str = Form(...), text: str = Form(...),
                  token: str = Form(...)):
    owner = str(request.state.uid)
    if (question not in english.QUESTIONS or len(text) > 4000 or
            not secrets.compare_digest(token.encode(), english.signature(owner, question, text).encode())):
        raise HTTPException(403, "invalid or expired evidence")
    feedback = english.language(question, text, True)
    if feedback["status"] != "complete":
        raise HTTPException(503, "local model unavailable")
    return feedback


@app.post("/transcribe")
def transcribe(request: Request, audio: UploadFile = File(...), language: str = Form("ko")):
    """Legacy PoC — raw STT result. Kept for ad-hoc verification."""
    suffix = Path(audio.filename or "rec.webm").suffix or ".webm"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        path = tmp.name
    try:
        uploads.save(audio, path)
        t0 = time.perf_counter()
        result = stt.transcribe(path, language=request.query_params.get("language", language))
        result["server_elapsed_s"] = time.perf_counter() - t0
        return JSONResponse(result)
    finally:
        try:
            os.unlink(path)
        except OSError:
            pass


@app.post("/convert/mp4")
def convert_mp4(video: UploadFile = File(...)):
    """Convert a stored practice video to MP4 for easier sharing/download."""
    suffix = Path(video.filename or "rec.webm").suffix or ".webm"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as src_tmp:
        src_path = src_tmp.name
    mp4_path = src_path + ".mp4"

    def cleanup() -> None:
        for p in (src_path, mp4_path):
            try:
                os.unlink(p)
            except OSError:
                pass

    try:
        uploads.save(video, src_path)
        _video_to_mp4(src_path, mp4_path)
        return FileResponse(
            mp4_path,
            media_type="video/mp4",
            filename=f"{_safe_download_stem(video.filename)}.mp4",
            background=BackgroundTask(cleanup),
        )
    except subprocess.SubprocessError as e:
        cleanup()
        error = uploads.failed(e)
        return JSONResponse({"error": error.detail}, error.status_code)
    except Exception:
        cleanup()
        raise


# Bounded, process-local checkpoints. Keep only mono PCM until prosody succeeds.
from dataclasses import dataclass, field
from threading import Lock, Timer


@dataclass
class AudioJob:
    lock: Lock = field(default_factory=Lock)
    pcm: bytes | None = None
    transcript: dict | None = None
    output: dict | None = None


jobs = {}
jobs_lock = Lock()


def expire(key):
    with jobs_lock:
        jobs.pop(key, None)


@app.post("/analyze")
def analyze(
    request: Request,
    audio: UploadFile | None = File(None),
    session_id: str = Form(...),
    language: str = Form("ko"),
    attempt: str = Form(""),
):
    require_owner(request, session_id)
    key = (request.state.uid, session_id, attempt, language)
    with jobs_lock:
        job = jobs.get(key)
        if job is None:
            if audio is None:
                raise HTTPException(410, "media required")
            if len(jobs) >= 128:
                raise HTTPException(503, "audio queue full")
            job = jobs[key] = AudioJob()
            timer = Timer(3600, expire, args=(key,))
            timer.daemon = True
            timer.start()

    with job.lock, tempfile.TemporaryDirectory() as tmp:
        if job.output is not None:
            return job.output
        wav = Path(tmp) / "audio.wav"
        start = time.perf_counter()
        try:
            if job.pcm is None:
                if audio is None:
                    raise HTTPException(410, "media required")
                src = Path(tmp) / "recording"
                uploads.save(audio, src)
                try:
                    _webm_to_wav(str(src), str(wav))
                except subprocess.CalledProcessError as exc:
                    if b"matches no streams" not in exc.stderr:
                        raise
                    # Only a decodable video with no audio stream may skip STT.
                    video = uploads.ffmpeg(
                        "-v", "error", "-i", str(src), "-map", "0:v:0", "-frames:v", "1",
                        "-vf", "scale=1:1", "-pix_fmt", "gray", "-f", "rawvideo", "-",
                    )
                    if not video:
                        raise
                    job.output = dict(session_id=session_id,language=language,full_transcript="",
                                      stt_segments=[],prosody_frames=[],audio_status="no_track",
                                      elapsed_s=time.perf_counter()-start)
                    return job.output
                job.pcm = wav.read_bytes()
            else:
                wav.write_bytes(job.pcm)
            if job.transcript is None:
                job.transcript = stt.transcribe(str(wav), language=language, final=True)
            result = job.transcript
            frames = analyze_prosody(str(wav), result["segments"])
            job.output = dict(
                session_id=session_id,
                language=result["language"],
                full_transcript=result["full_text"],
                stt_segments=_to_stt_segments(result["segments"]),
                prosody_frames=frames,
                elapsed_s=time.perf_counter() - start,
            )
            job.pcm = job.transcript = None
            return job.output
        except HTTPException:
            raise
        except Exception as error:
            return JSONResponse(
                {"stage": "signals" if job.transcript else "stt", "error": type(error).__name__},
                status_code=502 if job.pcm else 400,
            )


app.mount("/", StaticFiles(directory="static", html=True), name="static")
