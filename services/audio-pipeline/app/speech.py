"""The one speech recognizer this process loads."""
import os

from stt import STT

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
