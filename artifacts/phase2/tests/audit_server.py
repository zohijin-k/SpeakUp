"""Only run on the disposable local audio server with synthetic data."""

import hashlib
import sys
from pathlib import Path
import uvicorn

sys.path.insert(0, str(Path.cwd()))
import main
from routes import recordings
from speech import stt


def observe(fn):
    def wrapped(src, *args, **kwargs):
        def log(path, role):
            data = Path(path).read_bytes()
            print(
                "MEDIA", role, len(data), hashlib.sha256(data).hexdigest(), flush=True
            )

        log(src, fn.__name__)
        result = fn(src, *args, **kwargs)
        if fn.__name__ in ("_webm_to_wav", "_video_to_mp4"):
            log(args[0], Path(args[0]).suffix)
        return result

    return wrapped


recordings._webm_to_wav = observe(recordings._webm_to_wav)
recordings._video_to_mp4 = observe(recordings._video_to_mp4)
stt.transcribe = observe(stt.transcribe)
uvicorn.run(main.app, host="127.0.0.1", port=18001)
