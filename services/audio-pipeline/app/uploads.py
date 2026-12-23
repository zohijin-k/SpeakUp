"""Size and time limits for recordings sent to this server."""
import logging
import shutil
import subprocess
from pathlib import Path

from fastapi import HTTPException, Request, UploadFile

log = logging.getLogger("speakup.uploads")
MB = 1024 * 1024
# A 60 minute camera recording at the browser's usual 2.5 Mbps is about 1.1 GB.
RECORDING = 2048 * MB
# /transcribe only receives 4.5 second chunks while the learner is speaking.
CHUNK = 16 * MB
# The longest /api/english answer is 45 minutes and is limited to 96 MB by its handler.
LIMITS = {"/analyze": RECORDING, "/convert/mp4": RECORDING, "/transcribe": CHUNK, "/api/english": 96 * MB}
# Multipart boundaries and the other form fields.
FORM = MB

DECODE_SECONDS = 300
CONVERT_SECONDS = 1800


def refusal(request: Request) -> tuple[str, int] | None:
    """Check the declared size before the form parser writes the body to disk.

    uvicorn never delivers more than Content-Length, so the header is enough."""
    limit = LIMITS.get(request.url.path)
    if limit is None or request.method != "POST":
        return None
    length = request.headers.get("content-length", "")
    if not (length.isascii() and length.isdigit()):
        return "파일 크기를 확인할 수 없습니다.", 411
    if int(length) > limit + FORM:
        return f"파일이 너무 큽니다. {limit // MB}MB 이하만 보낼 수 있습니다.", 413
    return None


def save(upload: UploadFile, path: Path | str) -> None:
    """Copy in blocks. A long recording must not be held in memory."""
    with open(path, "wb") as target:
        shutil.copyfileobj(upload.file, target, MB)


def ffmpeg(*args: str, timeout: float = DECODE_SECONDS) -> bytes:
    """Read local files only, with the same protocols as /api/english."""
    return subprocess.run(
        ["ffmpeg", "-nostdin", "-y", "-protocol_whitelist", "file,pipe", *args],
        check=True, capture_output=True, timeout=timeout,
    ).stdout


def failed(error: subprocess.SubprocessError) -> HTTPException:
    """Keep ffmpeg's output, which contains server paths, in the log."""
    if isinstance(error, subprocess.TimeoutExpired):
        log.warning("ffmpeg stopped after %s seconds", error.timeout)
        return HTTPException(504, "변환 시간이 초과됐습니다.")
    log.warning("ffmpeg failed: %s", (error.stderr or b"").decode(errors="ignore")[-500:])
    return HTTPException(400, "읽을 수 없는 파일입니다.")
