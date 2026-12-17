"""Adversarial Ollama HTTP responses and tampered coach output. No network."""

import asyncio, json, sys
from pathlib import Path
from unittest.mock import patch
import httpx

sys.path[:0] = [str(Path.cwd()), str(Path.cwd() / "services/aggregator")]
from app.events import build_bundle
from app.session import Session
from packages.schema import SttSegment, ProsodyFrame
from packages.schema.grounding import catalog, verify

data = json.loads(Path("artifacts/baseline-verification/evidence/Kko.json").read_text())
session = Session(
    "fixture",
    0,
    stt_segments=[SttSegment(**s) for s in data["stt_segments"]],
    prosody_frames=[ProsodyFrame(**p) for p in data["prosody_frames"]],
)
bundle = build_bundle(session)
original = bundle.model_dump(mode="json")
from services.coach.app import evaluation


async def fake(*outputs):
    requests = []

    async def send(url, json):
        requests.append(json)
        assert url.endswith("/api/chat")
        assert bundle.full_transcript not in json["messages"][1]["content"]
        content = outputs[len(requests) - 1]
        return httpx.Response(
            200,
            request=httpx.Request("POST", url),
            json=dict(message=dict(content=content)),
        )

    with (
        patch.object(evaluation.llm, "PROVIDER", "ollama"),
        patch.object(httpx.AsyncClient, "post", side_effect=send),
    ):
        try:
            return await evaluation.evaluate(bundle)
        finally:
            assert len(requests) == len(outputs)


async def main():
    ids = ["pace_slow.link", "fillers.review", "pause.cue"]
    assert all(key in catalog(bundle).choices for key in ids)
    invalid = [
        "pace_fast.pause",
        "pace_range.maintain",
        "청중이 감동했다",
        "gaze.compare",
        "분당 999어절",
        "“없던 발언”",
        None,
        {"id": ids[0], "score": 99},
    ]
    for row in invalid:
        result = await fake(json.dumps(dict(choices=[ids[0], row, *ids[1:]])))
        assert [
            r.id for r in result.recommendations
        ] == ids and result.rejected_items == 1
        print("PASS reject one, keep three", row)
    mixed = dict(
        choices=ids,
        rubric={"logic": 5},
        overall_summary="청중이 감동했다",
        accuracy_overall=99,
    )
    result = await fake(json.dumps(mixed))
    assert result.rejected_items == 3 and result.rubric is None
    assert (
        "감동" not in result.overall_summary
        and result.accuracy_overall == bundle.accuracy_overall
    )
    print("PASS ignore invented summary, rating and score")
    for field, value in [
        ("interpretation", "빨라요"),
        ("observation", "999점"),
        ("evidence_t", [0, 999]),
        ("source", "other"),
        ("suggestion", "“없던 발언”"),
        ("positive", True),
    ]:
        wire = result.model_dump(mode="json")
        wire["recommendations"][0][field] = value
        wire.update(
            accuracy_overall=99,
            overall_summary="청중이 감동했다",
            accuracy_per_axis=[],
            strengths=["fake"],
        )
        repaired = verify(bundle, wire)
        assert [r.id for r in repaired.recommendations] == ids[
            1:
        ] and repaired.rejected_items == 4
        assert (
            repaired.accuracy_per_axis == bundle.accuracy_per_axis
            and not repaired.strengths
        )
        assert "감동" not in repaired.overall_summary
        print("PASS aggregator rejected tampered", field)
    try:
        verify(bundle, wire | dict(session_id="foreign"))
    except ValueError:
        pass
    else:
        raise AssertionError("foreign report accepted")
    try:
        await fake("not-json", json.dumps(dict(choices=invalid)))
    except ValueError:
        pass
    else:
        raise AssertionError("fabricated fallback")
    valid = await fake(
        "null", json.dumps(dict(choices=[ids[0], ids[0], "pace_slow.rhythm"]))
    )
    assert (
        len(valid.recommendations) == 1 and bundle.model_dump(mode="json") == original
    )
    print(
        "PASS foreign report rejected, two invalid responses stop, one retry recovers, dedup, frozen measurements"
    )
    for rate, label in [
        (109.99, "slow"),
        (110, "range"),
        (170, "range"),
        (170.01, "fast"),
    ]:
        test = bundle.model_copy(deep=True)
        test.aggregates.avg_wpm = rate
        choices = catalog(test).choices
        pace = [x for x in choices.values() if x.unit == "wpm"]
        assert len(pace) == 2 and all(
            x.id.startswith(f"pace_{label}.") and x.value == rate for x in pace
        )
        print("PASS boundary", rate, pace[0].observation, label)
    for row in ["value", "unit"]:
        wire = result.model_dump(mode="json")
        wire["recommendations"][0][row] = 999
        assert len(verify(bundle, wire).recommendations) == 2
        print("PASS tampered", row)
    session.prosody_frames = []
    assert not catalog(build_bundle(session)).choices
    session.stt_segments = []
    assert not catalog(build_bundle(session)).choices
    print("PASS transcript only and no signals")


asyncio.run(main())
