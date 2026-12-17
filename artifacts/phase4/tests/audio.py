import sys
from pathlib import Path

sys.path.insert(0, "services/audio-pipeline/app")
from stt import STT
from toeic_bank import narration

model = STT("base", device="cpu", compute_type="int8")
for name, text in narration():
    result = model.transcribe(str(Path("apps/web/public/toeic") / name), language="en")
    assert result["duration_s"] > 1 and result["word_count"] > 1
    print(
        name,
        round(result["duration_s"], 2),
        text,
        "=>",
        result["full_text"],
        flush=True,
    )
