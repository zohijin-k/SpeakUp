"""Recorded practice: speech analysis and MP4 conversion.

  POST /transcribe  short chunks while the learner is speaking, raw STT result
  POST /convert/mp4 a stored practice video as MP4
  POST /analyze     webm → ffmpeg → wav → STT + prosody per segment. The practice flow calls it at
                    session end and forwards the result into the aggregator's /session/end body.
"""
import os
import subprocess
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path
from threading import Lock, Timer

import uploads
from common import require_owner
from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from prosody import analyze_prosody
from speech import stt
from starlette.background import BackgroundTask

router = APIRouter()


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


@router.post("/transcribe")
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


@router.post("/convert/mp4")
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


@router.post("/analyze")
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
