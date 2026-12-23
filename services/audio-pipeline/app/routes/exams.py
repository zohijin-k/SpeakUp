"""TOEIC Speaking, OPIc and English drills."""
from concurrent.futures import ThreadPoolExecutor
import re
import secrets
import subprocess
import tempfile
from pathlib import Path

import english
import opic
import toeic
import uploads
from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from speech import stt

router = APIRouter()


@router.get("/api/toeic")
def toeic_catalog():
    return list(toeic.BANK.values())


@router.post("/api/toeic/review")
def toeic_review(request: Request, owner: str = Form(...), question: str = Form(...),
                 text: str = Form(..., max_length=6000)):
    """Learner-confirmed transcript only. No acoustic claims, LLM or STT retry."""
    if owner != str(request.state.uid):
        raise HTTPException(403, "account changed")
    if question not in toeic.BANK or not re.search("[a-zA-Z]", text):
        raise HTTPException(422, "invalid prompt or transcript")
    text = text.strip()
    return toeic.assess(question, text, text, {}, [])


@router.get("/api/opic")
def opic_catalog():
    return list(opic.BANK.values())


@router.post("/api/opic/review")
def opic_review(request: Request, owner: str = Form(...), question: str = Form(...),
                text: str = Form(..., max_length=60000)):
    if owner != str(request.state.uid):
        raise HTTPException(403, "account changed")
    if question not in opic.BANK or not re.search("[a-zA-Z]", text):
        raise HTTPException(422, "invalid prompt or transcript")
    return opic.assess(question, text.strip(), text.strip(), {}, [])


@router.get("/api/english")
def english_catalog():
    return english.catalog()


@router.post("/api/english")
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


@router.post("/api/english/retry")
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
