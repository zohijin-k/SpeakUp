import sys
from faster_whisper import WhisperModel
m = WhisperModel(sys.argv[1], device="cpu", compute_type="int8")
for path in sys.argv[2:]:
    segs, info = m.transcribe(path, language="en", beam_size=5, word_timestamps=True, vad_filter=True, vad_parameters={"min_silence_duration_ms": 500})
    segs = list(segs)
    words = [w for s in segs for w in s.words]
    print(path.split("/")[-1], "|", " ".join(s.text.strip() for s in segs), "| mean prob %.4f" % (sum(w.probability for w in words) / len(words)))
