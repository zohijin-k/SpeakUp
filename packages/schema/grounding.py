"""A report can only select interventions supported by this frozen SessionBundle.

No prose, times, scores, user quotes or diagnoses are accepted from the model.
The coach and the aggregator independently resolve IDs against the same inputs.
"""

import re
from dataclasses import dataclass
from math import isfinite

from .event import EventKind, SessionBundle
from .report import (
    ComprehensiveReport,
    EvidenceClip,
    Finding,
    Recommendation,
    SubtitleSegment,
)


PACE_RANGE = (110, 170)
LONG_PAUSE_S = 3.0
# Below this many words a slow average says how little was said, not how fast.
FEW_WORDS = 20
GREETING = re.compile(
    r"(안녕(하세요|하십니까|히\S*)?|반갑\S*|반가\S*|여러분|모두|하이|헬로|네|예|음+|어+|아+|저기|그|자)"
)
NEXT_WORDS = {
    "interview": "질문에 대한 답을 먼저 한 문장으로 말하고, 직접 한 일과 그 결과를 한 문장씩 이어 보세요.",
    "customer_service": "상대의 용건을 확인한 뒤 도울 수 있는 일과 다음 순서를 한 문장씩 이어 말해 보세요.",
}
STORY = (
    "이야기할 일 하나를 정하고 무슨 일이 있었는지, 왜 그랬는지, 그래서 어땠는지를 한 문장씩 이어 말해 보세요. "
    "예: “오늘 친구와 점심을 먹었어요. 오랜만에 만나서 할 말이 많았어요. 다음 주에 또 보기로 했어요.”"
)


@dataclass
class Catalog:
    choices: dict[str, Recommendation]
    limits: list[str]


def catalog(bundle: SessionBundle) -> Catalog:
    options = {}
    limits = [
        "전사문은 자동 인식 결과입니다. 내용의 정확성이나 청중 반응은 평가하지 않았습니다."
    ]
    axes = {x.axis: x for x in bundle.accuracy_per_axis if x.available}
    duration = bundle.duration_s

    def offer(
        topic,
        source,
        interval,
        measurement,
        unit,
        observation,
        interpretation,
        actions,
        positive=False,
    ):
        for action, suggestion in actions.items():
            key = f"{topic}.{action}"
            options[key] = Recommendation(
                id=key,
                source=source,
                value=measurement,
                unit=unit,
                evidence_t=interval,
                observation=observation,
                interpretation=interpretation,
                suggestion=suggestion,
                positive=positive,
            )

    segments = [
        s
        for s in bundle.stt_segments
        if s.is_final and s.text.strip() and 0 <= s.t_start < s.t_end <= duration
    ]
    words = [w for s in segments for w in s.words]
    counts = sum(len(s.text.split()) for s in segments)
    probabilities = [w.prob for w in words if w.prob is not None]
    uncertain = bool(probabilities) and (
        any(not 0 <= prob <= 1 for prob in probabilities)
        or sum(probabilities) / len(probabilities) < 0.6
    )
    audio = "delivery" in axes and bool(segments)
    rate = bundle.aggregates.avg_wpm
    low, high = PACE_RANGE
    said = [re.sub(r"[^\w]", "", w) for s in segments for w in s.text.split()]
    content = [w for w in said if w and not GREETING.fullmatch(w)]
    greeting = len(content) <= 3 and len(content) < len(said)
    # A brief answer at a normal pace is still read as speech. Only a sparse one is not.
    sparse = (
        audio
        and not uncertain
        and duration >= 8
        and counts < FEW_WORDS
        and (greeting or not isfinite(rate) or rate < low)
    )
    measured = audio and not uncertain and not sparse and counts >= 6 and duration >= 8
    if not audio:
        limits.append(
            "유효한 전사와 음성 지표를 함께 확인할 수 없어 말 전달 평가는 보류했습니다."
        )
    elif uncertain:
        limits.append(
            "전사 신뢰도가 낮아 음성 해석을 보류했습니다. 원본과 전사를 대조하세요."
        )
    elif sparse:
        limits.append(
            f"말한 양이 {FEW_WORDS}어절보다 적어 평균 속도와 필러는 평가하지 않았습니다."
        )
        offer(
            "content",
            "stt_segments",
            (0, duration),
            counts,
            "count",
            f"분석 구간 {duration:.1f}초 동안 자동 전사된 말 {counts}어절",
            "인사말이 대부분이고 주제에 대한 이야기는 거의 없습니다. 속도보다 할 말을 늘리는 것이 먼저입니다."
            if greeting
            else "말한 내용이 짧아 전달 방식을 평가하기 어렵습니다. 속도보다 할 말을 늘리는 것이 먼저입니다.",
            {"continue": NEXT_WORDS.get(bundle.scenario, STORY)},
        )
    elif not measured:
        limits.append(
            "발표가 8초 미만이거나 전사가 6어절 미만이어서 평균 속도와 필러 해석을 보류했습니다."
        )

    if measured and isfinite(rate) and rate > 0:
        # Near a boundary, rounding must not put an out-of-band reading inside the range.
        displayed = f"{rate:.1f}"
        if rate < low <= float(displayed):
            value = f"분석 구간 {duration:.1f}초 기준 평균 분당 {low}어절 미만"
        elif rate > high >= float(displayed):
            value = f"분석 구간 {duration:.1f}초 기준 평균 분당 {high}어절 초과"
        else:
            value = f"분석 구간 {duration:.1f}초 기준 평균 분당 {displayed}어절"
        args = ("aggregates.avg_wpm", (0, duration), rate, "wpm", value)
        if rate < low:
            offer(
                "pace_slow",
                *args,
                f"평균 속도가 앱의 권장 범위 하한인 분당 {low}어절보다 낮습니다.",
                {
                    "link": "문장 끝과 다음 문장 첫 단어를 이어 읽으며 간격을 조금씩 줄여 보세요.",
                    "rhythm": "짧은 문단을 조금 더 빠른 박자에 맞춰 읽고 다시 녹음해 비교해 보세요.",
                },
            )
        elif rate > high:
            offer(
                "pace_fast",
                *args,
                f"평균 속도가 앱의 권장 범위 상한인 분당 {high}어절보다 높습니다.",
                {
                    "pause": "한 문장을 의미 단위로 나누고 경계에서 짧게 쉬어 보세요.",
                    "stress": "핵심 단어에 밑줄을 긋고 그 부분을 천천히 또렷하게 읽어 보세요.",
                },
            )
        else:
            offer(
                "pace_range",
                *args,
                f"평균 속도가 앱의 권장 범위인 분당 {low}~{high}어절 안에 있습니다.",
                {
                    "maintain": "지금의 평균 속도를 유지하며 다른 문단을 읽어 보세요.",
                    "compare": "시작과 끝을 각각 다시 들어 보고 구간별 리듬을 비교해 보세요.",
                },
                True,
            )

    elif measured:
        limits.append("속도 측정값이 유효하지 않아 평균 속도 해석을 보류했습니다.")

    seen = set()
    for index, event in enumerate(bundle.events):
        if event.kind in seen or not 0 <= event.t_start < event.t_end <= duration:
            continue
        metrics = event.metrics or {}
        span = (event.t_start, event.t_end)
        source = f"events[{index}].metrics."
        if event.kind == EventKind.LONG_PAUSE and audio and not uncertain:
            gap = metrics.get("pause_s", 0)
            if not isfinite(gap) or gap < LONG_PAUSE_S:
                continue
            # The event covers the preceding utterance. The pause follows its end.
            offer(
                "pause",
                source + "pause_s",
                span,
                gap,
                "seconds",
                f"{event.t_end:.1f}초에 끝난 전사 구간 뒤 공백 {gap:.1f}초",
                "전사 구간 뒤의 공백이 긴 쉼 기준인 3초 이상입니다.",
                {
                    "cue": "이 지점에서 다음 문장의 첫 단어를 미리 떠올리고 이어서 읽어 보세요."
                },
            )
        elif event.kind == EventKind.FILLER_BURST and measured:
            hits = metrics.get("filler_count", 0)
            if not isfinite(hits) or hits < 2 or not float(hits).is_integer():
                continue
            offer(
                "fillers",
                source + "filler_count",
                span,
                hits,
                "count",
                f"{span[0]:.1f}~{span[1]:.1f}초 전사에서 필러 후보 {int(hits)}개",
                "규칙 분석에서 이 구간에 필러 후보가 집중됐습니다.",
                {
                    "review": "해당 구간을 듣고 실제로 불필요한 말만 뺀 뒤 다시 말해 보세요."
                },
            )
        else:
            continue
        seen.add(event.kind)

    gaze = bundle.aggregates.gaze_central_fraction
    if "gaze" in axes and 0 <= gaze <= 1 and bundle.tracked_seconds >= 3:
        offer(
            "gaze",
            "aggregates.gaze_central_fraction",
            (0, duration),
            gaze,
            "fraction",
            f"추적된 영상의 평균 정면 응시 비율 {gaze * 100:.1f}%",
            "추적된 프레임의 정면 응시 지표입니다. 실제 청중과의 눈맞춤은 알 수 없습니다.",
            {
                "compare": "카메라를 바라보는 구간과 자료를 보는 구간을 복기 영상에서 비교해 보세요."
            },
        )
    else:
        limits.append("영상 추적 자료가 충분하지 않아 비언어 해석을 보류했습니다.")
    return Catalog(options, limits)


def select(candidates: Catalog, response: object):
    if not isinstance(response, dict) or not isinstance(response.get("choices"), list):
        raise ValueError("missing selection")
    chosen = []
    topics = set()
    rejected = len(response.keys() - {"choices"})
    for key in response["choices"]:
        item = candidates.choices.get(key) if isinstance(key, str) else None
        if not item:
            rejected += 1
            continue
        topic = key.split(".")[0]
        if topic not in topics and len(chosen) < 3:
            chosen.append(item)
            topics.add(topic)
    if not chosen:
        raise ValueError("no supported recommendation")
    return chosen, rejected


def render(
    bundle: SessionBundle,
    selected: list[Recommendation],
    limits: list[str],
    rejected: int = 0,
):
    """Construct every displayed finding afresh from the approved measurement catalog."""
    strengths = []
    improvements = []
    clips = []
    for item in selected:
        finding = Finding(
            text=item.interpretation,
            evidence_t=list(item.evidence_t),
            suggestion=item.suggestion,
        )
        (strengths if item.positive else improvements).append(finding)
        clips.append(
            EvidenceClip(
                t_start=item.evidence_t[0],
                t_end=item.evidence_t[1],
                reason=item.observation,
            )
        )
    return ComprehensiveReport(
        session_id=bundle.session_id,
        rubric=None,
        overall_summary=" ".join(
            f"{item.observation}. {item.interpretation}" for item in selected
        ),
        strengths=strengths,
        improvements=improvements,
        top_priorities=improvements[:1],
        evidence_clips=clips,
        recommendations=selected,
        limitations=limits,
        rejected_items=rejected,
        accuracy_overall=bundle.accuracy_overall,
        accuracy_per_axis=bundle.accuracy_per_axis,
        quality_buckets=bundle.quality_buckets,
        score_timeline=bundle.score_timeline,
        annotated_moments=bundle.annotated_moments,
        subtitle_segments=[
            SubtitleSegment.model_validate(s.model_dump()) for s in bundle.stt_segments
        ],
    )


def verify(bundle: SessionBundle, response: object):
    """Rebuild even if a coach returns extra claims or a malformed sibling."""
    if (
        not isinstance(response, dict)
        or response.get("session_id") != bundle.session_id
    ):
        raise ValueError("wrong session")
    candidates = catalog(bundle)
    accepted = []
    rows = response.get("recommendations")
    if not isinstance(rows, list):
        raise ValueError("missing evidence")
    for row in rows:
        if isinstance(row, dict) and isinstance(row.get("id"), str):
            original = candidates.choices.get(row["id"])
            if original and original.model_dump(mode="json") == row:
                accepted.append(original.id)
    selected, rejected = select(candidates, {"choices": accepted})
    count = response.get("rejected_items", 0)
    return render(
        bundle,
        selected,
        candidates.limits,
        rejected
        + len(rows)
        - len(accepted)
        + (count if type(count) is int and count > 0 else 0),
    )
