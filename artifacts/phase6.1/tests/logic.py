"""Synthetic checks for logic errors found in the December review. No device, network or database."""

import json
import os
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[3]
part = sys.argv[1]
failed = []


def check(name, actual, expected):
    if actual != expected:
        failed.append(name)
        print(f"FAIL {name}\n  expected {expected!r}\n  actual   {actual!r}")


def speech():
    sys.path.insert(0, str(ROOT / "services/audio-pipeline/app"))
    import english
    import prosody
    import toeic

    def legacy(text):
        out = english.language(next(iter(english.QUESTIONS)), text, True)
        return out["edits"]

    # A pronoun that is not the subject must not be corrected.
    for text in [
        "The trees in it are beautiful.",
        "What I want to tell you is that it was fun.",
        "People who use it don't complain.",
        "What I like about you is your smile.",
        "My friend and I are going to Seoul.",
        "The people next to him and it are tall.",
        "Between you and I are many differences.",
    ]:
        check("clean: " + text, toeic.corrections(text)[2], text)
        check("legacy clean: " + text, legacy(text), [])
    for wrong, right in [
        ("It are quiet.", "It is quiet."),
        ("I think they is open.", "I think they are open."),
        ("I was late because he don't drive.", "I was late because he doesn't drive."),
        ("It was raining, but they is open.", "It was raining, but they are open."),
    ]:
        check("error: " + wrong, toeic.corrections(wrong)[2], right)

    for text, spoken in [
        ("I know who I am and what I want.", "I know who I am and what I want."),
        ("I would if I could.", "I would if I could."),
        ("I am happy and I would go.", "I'm happy and I'd go."),
    ]:
        check("spoken: " + text, english.spoken_version(text), spoken)

    # Only clear hesitation sounds count as Korean fillers.
    said = "음, 그 사람은 이제 막 도착했고 약간 어... 피곤해 보였어요 아 근데 뭐 저 저기".split()
    check("fillers", prosody._filler_match([{"word": w} for w in said]), (2, ["음", "어"]))

    # Pauses: one recognised segment with a six-second gap, then four seconds of waiting.
    def word(i, at):
        return {"word": f"w{i}", "start": at, "end": at + 0.3, "prob": 0.9}

    words = [word(i, i * 0.4) for i in range(10)] + [word(i, 6 + i * 0.4) for i in range(10, 20)]
    seg = {"start": 0.0, "end": words[-1]["end"], "text": "x", "words": words}
    parts = prosody.split_at_pauses([seg])
    check("pause split", [len(p["words"]) for p in parts], [10, 10])
    check("pause kept", round(parts[1]["start"] - parts[0]["end"], 1), 6.1)
    even = {"start": 0.0, "end": 4.0, "text": "x", "words": words[:10]}
    check("no pause, no split", prosody.split_at_pauses([even]), [even])
    check("no words", prosody.split_at_pauses([{"start": 0, "end": 1}]), [{"start": 0, "end": 1}])

    import numpy as np
    import soundfile as sf

    wav = Path(os.environ["OUT"]) / "tone.wav"
    end = words[-1]["end"]
    t = np.arange(int(16000 * (end + 4))) / 16000
    sf.write(wav, 0.1 * np.sin(2 * np.pi * 150 * t), 16000)
    frames = prosody.analyze_prosody(str(wav), [seg])
    check("long pause reported", round(frames[0]["pause_seconds"], 1), 6.1)
    check("trailing wait is not a pause", frames[-1]["pause_seconds"], 0.0)
    check("trailing silence kept", round(frames[-1]["silence_seconds"], 1), 4.0)
    check("rate ignores the pause", all(f["wpm"] > 130 for f in frames), True)


def times():
    sys.path.insert(0, str(ROOT / "services/audio-pipeline/app"))
    import toeic
    from toeic_bank import BANK

    def said(clock):
        h, m = map(int, clock.split(":")[:2])
        return f"{h % 12 or 12}{f':{m:02}' if m else ''} {'a.m.' if h < 12 else 'p.m.'}"

    seen = 0
    for key, q in BANK.items():
        if q.get("number") not in (9, 10) or "sheet" not in q:
            continue
        seen += 1
        rows = q["sheet"]["rows"]
        if q["number"] == 10:
            pairs = [f"{name} is at {clock}" for clock, name in rows[2:]]
            for text in [
                f"There are {['zero', 'one', 'two', 'three', 'four'][len(pairs)]} events. " + ". ".join(pairs) + ".",
                "The first one is here. " + ". The second one follows. ".join(pairs) + ".",
            ]:
                check(f"{key} {text}", [bool(v) for _, v in toeic.schedule(q, text)], [True] * len(pairs))
            wrong = ". ".join(f"{name} is at 3:17 a.m." for _, name in rows[2:])
            check(f"{key} wrong times", any(v for _, v in toeic.schedule(q, wrong)), False)
        else:
            clock, name = rows[1]
            good = f"No, that is incorrect. {name} starts at {clock}, one hour earlier."
            check(f"{key} {good}", [bool(v) for _, v in toeic.schedule(q, good)], [True, True])
            bad = f"No, that is incorrect. {name} starts at 3:17 a.m."
            check(f"{key} wrong", any(v for _, v in toeic.schedule(q, bad)), False)
    check("schedule questions found", seen >= 10, True)


def signals():
    sys.path[:0] = [str(ROOT), str(ROOT / "services/aggregator")]
    from app.dashboard import annotate_moments, most_telling
    from app.events import build_bundle
    from app.session import Session, spans
    from packages.schema import VisionFrame

    import inspect

    fields = dict(gaze_fixation_ratio=1, posture_sway=0, shoulder_tilt=0, expression_diversity=1, hand_gesture_freq=1)

    def frames(seconds, start=0.0, **kw):
        return [
            VisionFrame(t=start + i / 5, **{**fields, **kw}) for i in range(int(seconds * 5) + 1)
        ]

    def kinds(fr):
        return [e.kind.value.lower() for e in build_bundle(Session("x", 0, vision_frames=fr)).events]

    bad = dict(
        posture_sway=99, expression_diversity=0, hand_gesture_freq=0, head_pitch_deg=40, head_roll_deg=-20
    )
    found = " ".join(kinds(frames(30, **bad)))
    for kind in ["sway", "flat", "freeze", "tilt", "downward"]:
        check("until the end: " + kind, kind in found, True)

    tilt = [e for e in build_bundle(Session("x", 0, vision_frames=frames(30, head_roll_deg=-20))).events
            if "tilt" in e.kind.value.lower()]
    check("tilt left", ["왼쪽" in e.text for e in tilt], [True])
    tilt = [e for e in build_bundle(Session("x", 0, vision_frames=frames(30, head_roll_deg=20))).events
            if "tilt" in e.kind.value.lower()]
    check("tilt right", ["오른쪽" in e.text for e in tilt], [True])

    waving = dict(hands_tracked=True, motion_reversal_rate=3)
    check("hesitating hands stay off", any("hesitation" in k for k in kinds(frames(30, **waving))), False)

    away = frames(0.4, gaze_fixation_ratio=0) + frames(0.2, 20.4, gaze_fixation_ratio=0)
    check("no face is not a gaze lapse", "gaze_lapse" in kinds(away), False)
    check("span split", len(list(spans(frames(5) + frames(5, 20), lambda f: True, 3))), 2)

    moments = [
        SimpleNamespace(t=i, impact=-20 if i == 100 else -2) for i in range(101)
    ] + [SimpleNamespace(t=200 + i, impact=10) for i in range(10)]
    shown = most_telling(moments)
    check("cap", len(shown), 20)
    check("worst late moment kept", any(m.t == 100 for m in shown), True)
    check("praise kept", sum(m.impact > 0 for m in shown), 6)
    check("time order", [m.t for m in shown], sorted(m.t for m in shown))
    check("few stay whole", len(most_telling(moments[:5])), 5)
    check("no cap inside scoring", "max_moments" in inspect.signature(annotate_moments).parameters, False)


def coach():
    sys.path[:0] = [str(ROOT), str(ROOT / "services/coach")]
    os.environ["LLM_PROVIDER"] = "claude"
    os.environ["ANTHROPIC_API_KEY"] = "synthetic"
    from app import agent, llm

    sent = []

    def create(**kw):
        sent.append(kw)
        return SimpleNamespace(content=[SimpleNamespace(text=json.dumps(REPLY))])

    REPLY = {k: v for k, v in dict(
        speak=True, text="천천히 말해 보세요.", should_speak=True, message="천천히 말해 보세요.",
        coaching="천천히 말해 보세요.", tone="nudge", priority="low",
    ).items() if k in agent.AgentFeedbackResponse.model_fields}
    fields = agent.AgentTriggerRequest.model_fields
    req = agent.AgentTriggerRequest.model_validate(
        {k: v for k, v in dict(
            session_id="s", kind="speech_rate", t=10.0, payload={"wpm": 190}, scenario="presentation",
            focus_goals=["말 속도"], user_id="u",
        ).items() if k in fields}
    )
    fake = SimpleNamespace(messages=SimpleNamespace(create=create))
    with patch.object(llm, "_get_claude", lambda: fake):
        agent._generate_with_openai_compat(req, agent._claude_chat)
    check("claude is called once", len(sent), 1)
    check("claude system prompt", bool(sent[0]["system"]), True)
    check("claude roles", [m["role"] for m in sent[0]["messages"]], ["user"])


{"speech": speech, "times": times, "signals": signals, "coach": coach}[part]()
print(part, "FAILED" if failed else "passed")
sys.exit(bool(failed))
