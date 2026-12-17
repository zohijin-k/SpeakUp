"""Local stack, synthesized files only. A separate fixture tests visual signals."""

import json, subprocess, sys, tempfile, uuid
from pathlib import Path

import httpx

sys.path[:0] = [str(Path.cwd()), str(Path.cwd() / "services/aggregator")]
from app.events import build_bundle
from app.session import Session
from packages.schema import VisionFrame
from packages.schema.grounding import verify

base = Path("artifacts/baseline-verification/evidence")
client = httpx.Client(base_url="http://127.0.0.1:18001", timeout=250)


def post(path, **kwargs):
    return client.post(path, **kwargs).raise_for_status().json()


def start():
    sid = post("/api/sessions", json=dict(title="synthetic", scenario="presentation"))[
        "session"
    ]["id"]
    key = dict(session_id=sid, attempt="test")
    post("/session/start", json=key)
    return key


def analyze(key, path):
    data = post("/analyze", data=key, files={"audio": (path.name, path.read_bytes())})
    return {k: data[k] for k in ("stt_segments", "prosody_frames")}, data.get(
        "audio_status"
    )


def finish(key, data, case, expected, allowed):
    payload = key | data
    before = post("/session/end", json=payload | dict(prepare=True))
    after = post("/session/end", json=key)
    report = after["report"]
    assert before["events"] == after["events"]
    for field in [
        "accuracy_per_axis",
        "accuracy_overall",
        "subtitle_segments",
        "annotated_moments",
        "quality_buckets",
        "score_timeline",
    ]:
        assert before["report"][field] == report[field]
    assert [a["axis"] for a in report["accuracy_per_axis"] if a["available"]] == [
        "delivery"
    ]
    assert not report["rubric"] and "유령문장" not in report["overall_summary"]
    items = report.get("recommendations", [])
    topics = {r["id"].split(".")[0] for r in items}
    seconds = data["stt_segments"][-1]["t_end"]
    rate = 60 * sum(x["word_count"] for x in data["prosody_frames"]) / seconds
    print(
        case,
        round(rate, 2),
        after["ai_status"],
        json.dumps(
            [(r["id"], r["source"], r["observation"]) for r in items],
            ensure_ascii=False,
        ),
    )
    if not allowed:
        assert (
            before["ai_status"] == after["ai_status"] == "withheld"
            and not items
            and not report["overall_summary"]
        )
        assert any(expected in s for s in report["limitations"])
    else:
        assert after["ai_status"] == "complete" and topics and topics <= allowed
        if expected:
            assert expected in topics
        for r in items:
            assert 0 <= r["evidence_t"][0] < r["evidence_t"][1] <= seconds
            assert r["observation"] in report["overall_summary"]
            if r["id"].startswith("pace"):
                assert f"{rate:.1f}어절" in r["observation"]
                assert abs(rate - r["value"]) < 1e-6 and r["unit"] == "wpm"
                band = "slow" if rate < 110 else "fast" if rate > 170 else "range"
                assert r["id"].startswith(f"pace_{band}.")
            else:
                source = r["source"]
                event = after["events"][int(source.split("[")[1].split("]")[0])]
                assert [event["t_start"], event["t_end"]] == r["evidence_t"]
                metric = source.split(".")[-1]
                val = event["metrics"][metric]
                assert val == r["value"]
                assert (
                    f"{val:.1f}초" if metric == "pause_s" else f"{int(val)}개"
                ) in r["observation"]
    print("PASS", case)


def ffmpeg(*args):
    subprocess.run(
        [".venv/bin/ffmpeg", "-loglevel", "error", "-nostdin", *args], check=True
    )


def run(tmp):
    post(
        "/api/auth/signup",
        json=dict(email=uuid.uuid4().hex + "@example.test", password=uuid.uuid4().hex),
    )
    for silent in (False, True):
        key = start()
        dst = tmp / ("silent.mp4" if silent else "video.mp4")
        audio = ["-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono"] if silent else []
        ffmpeg("-f", "lavfi", "-i", "color=s=128x96:r=5", *audio, "-t", "9", dst)
        data, track = analyze(key, dst)
        assert not data["stt_segments"] and (silent or track == "no_track")
        r = client.post("/session/end", json=key | data)
        assert r.status_code == 422 and "측정 가능한" in r.text
        print(
            "PASS", dst.name, track, "no tracked face or speech, 422, no invented score"
        )
    frames = [
        VisionFrame(
            t=i / 5,
            gaze_fixation_ratio=0.72,
            posture_sway=0.01,
            shoulder_tilt=0.02,
            expression_diversity=0.4,
            hand_gesture_freq=0.3,
        )
        for i in range(46)
    ]
    bundle = build_bundle(Session("visual-only", 0, vision_frames=frames))
    report = verify(
        bundle,
        post(
            "http://127.0.0.1:18003/comprehensive", json=bundle.model_dump(mode="json")
        ),
    )
    assert [x.id for x in report.recommendations] == [
        "gaze.compare"
    ] and "72.0%" in report.overall_summary
    print("PASS synthetic tracking fixture + Ollama", report.overall_summary)
    prior = json.loads((base / "Kko.json").read_text())
    for case in ["short", "uncertain", "typo"]:
        data = {
            k: json.loads(json.dumps(prior[k][:1] if case == "short" else prior[k]))
            for k in ("stt_segments", "prosody_frames")
        }
        if case == "uncertain":
            for s in data["stt_segments"]:
                for w in s["words"]:
                    w["prob"] = 0.1
        if case == "typo":
            data["stt_segments"][0]["text"] = (
                "유령문장 " + data["stt_segments"][0]["text"]
            )
        finish(
            start(),
            data,
            case,
            {"short": "8초", "uncertain": "신뢰도", "typo": None}[case],
            {"pace_slow", "fillers", "pause"} if case == "typo" else set(),
        )
    key = start()
    data, _ = analyze(key, base / "K.wav")
    assert max(x["filler_count"] for x in data["prosody_frames"]) >= 2
    assert max(x["pause_seconds"] for x in data["prosody_frames"]) >= 3
    finish(
        key,
        data,
        "fillers + long pause / audio only",
        None,
        {"pace_slow", "fillers", "pause"},
    )
    for case, expected in [
        ("steady", "pace_range"),
        ("slow", "pace_slow"),
        ("fast", "pace_fast"),
    ]:
        dst = tmp / (case + ".wav")
        ffmpeg(
            "-i",
            f".venv/{case}0.wav",
            "-i",
            f".venv/{case}1.wav",
            "-filter_complex",
            "[0:a][1:a]concat=n=2:v=0:a=1",
            dst,
        )
        key = start()
        data, _ = analyze(key, dst)
        finish(key, data, case, expected, {expected})


with tempfile.TemporaryDirectory() as root:
    run(Path(root))
