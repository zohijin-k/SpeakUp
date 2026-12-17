"""Compute evidence for direct coaching from timed, non-question utterances."""

import re

from packages.schema.grounding import PACE_RANGE as LIMITS
from .agent import MultimodalContext

PACE = re.compile(
    r"속도|빠르|빠른|빨라|빠른가|느리|느린|느려|말의?\s*템포|분당|wpm|pace|말이\s*급",
    re.I,
)
FOLLOW_UP = re.compile(
    r"그럼|그러면|아까|방금|앞서|구체적|다시|예시|예를|그걸|그렇게|어떻게|왜|더\s*자세"
)
OTHER_TOPIC = re.compile(
    r"시선|제스처|손동작|목소리|자세(?!히|한|하게)|표정|발음|시작|도입|마무리|필러"
)


def pace_label(wpm):
    return "느림" if wpm < LIMITS[0] else "빠름" if wpm > LIMITS[1] else "권장 범위"


def observe(question: str, ctx: MultimodalContext):
    follow = bool(ctx.previous_answer and FOLLOW_UP.search(question))
    pace = PACE.search(question) or (
        follow
        and not OTHER_TOPIC.search(question)
        and PACE.search(ctx.previous_question + " " + ctx.previous_answer)
    )
    if not pace:
        return {"intent": "general", "follow_up": follow}, ""
    # Do not accept a bare pre-computed WPM or use the question as its own evidence.
    now = ctx.session_elapsed_s or 0
    windows = []
    for w in ctx.speech_windows:
        if not 0 <= now - w.t <= 30 or w.seconds > 30 or w.seconds > w.t + 1:
            continue
        if not w.text.strip() or w.text.strip().endswith(("?", "？")):
            continue
        if windows and w.t <= windows[-1].t:
            continue
        windows.append(w)
    seconds = sum(w.seconds for w in windows)
    words = sum(len(re.findall(r"\S+", w.text)) for w in windows)
    info = dict(
        intent="pace",
        follow_up=follow,
        windows=len(windows),
        seconds=round(seconds, 2),
        words=words,
        wpm=None,
        band="자료 부족",
    )
    if words < 6 or seconds < 8 or seconds > now + 1:
        return info, (
            f"질문을 제외한 최근 발표 발화가 {seconds:.1f}초, {words}어절로 "
            "속도 판단에 필요한 8초와 6어절을 모두 충족하지 못했습니다."
        )
    rate = round(60 * words / seconds, 1)
    info.update(wpm=rate, band=pace_label(rate))
    return info, (
        f"최근 발화 {seconds:.1f}초에 {words}어절로 평균 분당 {rate:g}어절입니다. "
        f"앱의 권장 범위는 분당 {LIMITS[0]}~{LIMITS[1]}어절이며 평균 속도 판정은 {info['band']}입니다."
    )


def check_reply(message, question, info, previous):
    def norm(text):
        return re.sub(r"\W", "", text).casefold()

    if re.search(
        r"작성 과제|코칭 영역|속도 판정|다시 쓰지|작성하|답변하|항목명|지시문|설명하세요",
        message,
    ):
        raise ValueError("instruction echo")
    reply = norm(message)
    if (
        len(reply) < 10
        or reply in {norm(question), norm(previous)}
        or re.search(r"(.{2,24}?)\1{3,}", message)
    ):
        raise ValueError("empty, echoed or repeated answer")
    if re.search(
        r"\d+([.,]\d+)?\s*(?:%|퍼센트|점|명|WPM|어절|회|초|분)", message, re.I
    ):
        raise ValueError("unsupported measurement")
    if info["intent"] != "pace":
        if re.search(r"시작|도입|첫마디", question) and not re.search(
            r"시작|도입|첫|인사|질문|서두", message
        ):
            raise ValueError("unrelated answer")
        return
    if re.search(
        r"\d|시선|자세|표정|손동작|발음이|청중이|목소리가|어떻게 말|코칭을 부탁|지도하|학생에게|판정을 다시",
        message,
    ):
        raise ValueError("outside measured scope")
    # A marked-up reading is an action demonstration, not an imperative.
    if info["follow_up"] and "예시" in question and "/" in message:
        groups = [norm(group) for group in message.split("/")]
        if set(groups) & {"도입부", "주요내용", "마무리", "예문", "본문"}:
            raise ValueError("placeholder instead of a reading example")
        if len(groups) >= 3 and all(groups) and len(set(groups)) == len(groups):
            return
        raise ValueError("invalid breath groups")
    if not re.search(
        r"세요|보시|해요|합니다|십시오|볼까요|좋습니다|봅시다|바랍니다", message
    ):
        raise ValueError("missing action")
    positive, wrong = {
        "빠름": (
            r"천천히|쉬|멈|여유|늦추|낮추|줄이|끊|느리",
            r"가속|빠르게|속도를?\s*높",
        ),
        "느림": (
            r"빠르|높여|올리|올려|줄이|줄여|이어|연결|짧|간결|간격|줄인",
            r"천천히|느리게|늦추|속도를?\s*줄",
        ),
        "권장 범위": (r"유지|지키|리듬|그대로|지켜|일정", r"너무|느리|빠르|높이|늦추"),
        "자료 부족": (
            r"말해|말씀|녹음|녹화|들려|발화|읽어|발표|말하",
            r"느리|빠르|안정|적절|적당|느려|빨라|천천히",
        ),
    }[info["band"]]
    if (
        info["follow_up"]
        and "예시" in question
        and not re.search(r"예를|예시|[‘’“”'/]", message)
    ):
        raise ValueError("example missing")
    if (
        norm(question) in reply
        or not re.search(positive, message)
        or re.search(wrong, message)
    ):
        raise ValueError("direction not grounded")
