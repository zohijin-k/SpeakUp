"""Whether this server and the services behind it can take an answer."""
import os
import shutil

import english
import httpx
from common import AGG, COACH, db_error
from db import init_db
from fastapi import APIRouter
from speech import stt

router = APIRouter()


@router.get("/api/health/db")
async def db_health():
    try:
        init_db()
        return {"ok": True}
    except Exception as e:
        return db_error(e)


@router.get("/api/health/ready")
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
