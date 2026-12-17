"""Offline checks for grading boundaries using the baseline inputs."""

import sys
import json
from pathlib import Path


root = Path.cwd()
sys.path.insert(0, str(root))
from packages.schema import SttSegment, ProsodyFrame

for service in ["aggregator", "coach"]:
    sys.path.insert(0, str(root / "services" / service))
    if service == "aggregator":
        from app.session import Session
        from app.events import build_bundle

        for language in ["Kko", "Aen"]:
            data = json.loads(
                (
                    root / f"artifacts/baseline-verification/evidence/{language}.json"
                ).read_text()
            )
            s = Session(
                language,
                0,
                stt_segments=[SttSegment(**x) for x in data["stt_segments"]],
                prosody_frames=[ProsodyFrame(**x) for x in data["prosody_frames"]],
            )
            bundle = build_bundle(s)
            axes = [a.axis for a in bundle.accuracy_per_axis if a.available]
            assert axes == ["delivery"]
            print(
                "PASS audio-only",
                language,
                axes,
                bundle.accuracy_overall,
                [e.kind.value for e in bundle.events],
            )
            if language == "Kko":
                assert {"filler_burst", "long_pause", "wpm_slow"} <= {
                    e.kind.value for e in bundle.events
                }
        for key in list(sys.modules):
            if key == "app" or key.startswith("app."):
                del sys.modules[key]
    else:
        from app.rubric import list_available_scenarios, load_rubric

        for key in list_available_scenarios():
            assert load_rubric(key).id == key
        assert load_rubric("unknown").id == "presentation"
        print("PASS rubric selection and fallback", list_available_scenarios())
