"""Conservative, inspectable feedback. Missing evidence is not a factual verdict."""

import itertools
import re
from collections import Counter
from difflib import SequenceMatcher

import reliability
from english import RULES, evaluate, spoken_version, subject_unclear
from toeic_bank import BANK, INTERVIEWS, OPINIONS

# Facts checked against the final local photographs, in photo-N order.
PHOTOS = [
    (
        "a woman arranging flowers in a shop",
        "woman|lady|florist",
        "sort(?:s|ing)?|arrang(?:e|es|ing|ed)|mak(?:e|es|ing)|hold(?:s|ing)?|put(?:s|ting)?|work(?:s|ing)? with",
        "flower|bouquet|sunflower|rose|tulip",
        "apron|vase|scissors",
        "on the (counter|table)|behind the counter|in a (flower shop|store)",
    ),
    (
        "two people playing chess across a table",
        "two (people|players|adults)|man and a woman|woman and a man|couple",
        "play(?:s|ing)?|mov(?:e|es|ing)|sitting|seated",
        "chess|board game",
        "table|tree|piece",
        "across from|opposite|at a table|in (a|the) park|outdoors|outside",
    ),
    (
        "a man working on a red bicycle",
        "man|mechanic|guy",
        "repair(?:s|ing)?|fix(?:es|ing)?|working on|adjust(?:s|ing)?",
        "bicycle|bike|wheel|tire|tyre",
        "tool|wrench|glasses",
        "on the wall|next to|in (a|the) (shop|workshop|garage)|beside",
    ),
    (
        "a woman presenting a chart to two seated people",
        "three (people|workers|colleagues)|woman|presenter",
        "(?:point|present|explain|show)(?:s|ing)?",
        "chart|graph|whiteboard|board",
        "laptop|cup|notebook",
        "at (a|the) table|in (an|the) office|next to|in front of|beside",
    ),
    (
        "a woman carrying a box between shelves",
        "woman|lady|worker",
        "carry(?:ing)?|carries|(?:hold|walk)(?:s|ing)?|mov(?:e|es|ing)",
        "box|package|parcel|carton",
        "shelf|shelves|rack|pallet",
        "between|on both sides|in (a|the) warehouse|down (an|the) aisle",
    ),
    (
        "two men paddling a yellow canoe",
        "two (people|men|paddlers)|men",
        "paddl(?:e|es|ing)|row(?:s|ing)?|canoeing",
        "canoe|boat",
        "vest|life jacket|tree|paddle",
        "on (a|the) (lake|water|river)|behind|in (a|the) (boat|canoe)|outdoors",
    ),
    (
        "a baker holding a tray of bread by an oven",
        "baker|man|chef",
        "(?:bak|tak|remov)(?:e|es|ing)|hold(?:s|ing)?|put(?:s|ting)?",
        "bread|roll|bun|tray",
        "oven|glove|hat",
        "in (a|the) (kitchen|bakery)|out of|in front of|next to",
    ),
    (
        "a woman walking a dog along the beach",
        "woman|lady|person",
        "(?:walk|lead|hold)(?:s|ing)?",
        "dog|puppy",
        "leash|wave|ocean|sea",
        "on (a|the) beach|by the sea|along|near the water|on the sand",
    ),
    (
        "two workers sweeping leaves on a sidewalk",
        "two (people|workers)|man and a woman|workers",
        "(?:sweep|clean|collect|gather)(?:s|ing)?",
        "leaves|leaf|sidewalk|pavement",
        "broom|vest|tree",
        "on (a|the) (sidewalk|street|pavement)|outside|near a building|outdoors",
    ),
    (
        "a man speaking into a microphone at a desk",
        "man|guy|speaker|host",
        "(?:speak|talk|record|broadcast)(?:s|ing)?",
        "microphone|mic",
        "headphone|computer|monitor|screen",
        "at (his|a|the) desk|in (a|the) studio|in front of|next to",
    ),
]
CUES = {
    "교통수단": "bus|train|subway|walk|drive|bike|car|foot|taxi|cycle|scooter",
    "소요 시간": r"(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\w+teen|\w+ty|a few|several|an?)\s+(?:minutes?|hours?|seconds?)|half an hour",
    "최근 시점": "last|yesterday|ago|today|never|when I|recently|in [0-9]{4}|since",
    "목적지": "to (?:the |a )?\\w+|home|downtown|never",
    "빈도": "every|daily|weekly|weekends?|often|usually|sometimes|always|rarely|never|once|twice|times|days|occasionally",
    "만드는 음식": "(?:make|cook|prepare|bake) (?!at |every |on |with |for |in |daily|often|twice|once)\\w+|pasta|rice|soup|salad|eggs?|chicken|pizza|noodles",
    "배운 대상": "mother|father|mom|dad|aunt|uncle|sister|brother|parents?|teacher|myself|family|friend|grandmother|videos?|online|class|youtube",
    "장치": "laptop|computer|desktop|tablet|phone|smartphone|ipad|macbook",
    "상대": "with (?:my |a )?\\w+|friend|mother|client|boss|family|colleague",
    "장르": "fiction|novels?|romance|mystery|fantasy|history|comics?|biographies|science|nonfiction|adventure|thrillers?",
    "장소": "home|outside|outdoors|park|gym|library|bed|room|cafe|train|bus|office|school|beach|pool|studio|at [a-z]+",
    "시간대": "morning|evening|night|afternoon|bedtime|before|after|noon|o'clock",
    "운동": "run|running|walk|walking|jog|jogging|swim|swimming|yoga|weights|soccer|tennis|cycling|basketball|pilates|gym|hiking|workout|lift(?:ing)? weights|work out|ride my bike",
    "선택": "prefer|rather|choose|pick|like|better|want|would|opt for|go with|I'd|my choice",
    "주장": "I (?:think|feel|believe|prefer|agree|disagree|support|oppose|do not|don't|would)|should|shouldn't|in my opinion|in my view|to me|I am in favou?r of|better|more important|less important",
    "이유": "because|since|reason|that way|this way|so that|helps?|saves?|allows?|makes?|due to|as a result|in order to",
    "사례": "for example|for instance|such as|when I|last (?:year|month|week)|my (?:friend|family|experience|company|school)|once I|I used to|years? ago",
}


def words(text):
    return re.findall(r"[a-z0-9]+(?:'[a-z]+)?", text.lower().replace("’", "'"))


def reading(reference, text):
    # Whisper often writes small cardinal numbers as digits.
    def normalized(text):
        return [
            NUMS[int(w)] if w in {str(i) for i in range(13)} else w for w in words(text)
        ]

    a, b = normalized(reference), normalized(text)
    edits = []
    match = 0
    for tag, i, j, k, l in SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag == "equal":
            match += j - i
            continue
        common = min(j - i, l - k)

        def note(kind, original, actual, position):
            edits.append(
                f"{position + 1} · {kind} · {' '.join(original) or '∅'} → {' '.join(actual) or '∅'}"
            )

        if common:
            note("대체", a[i : i + common], b[k : k + common], i)
        if j - i > common:
            note("누락", a[i + common : j], [], i + common)
        if l - k > common:
            note("추가", [], b[k + common : l], i + common)
    return {
        "changes": edits,
        "matched": match,
        "total": len(a),
        "end": b[-3:] == a[-3:],
    }


NUMS = [
    "zero",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
]
DATES = {
    12: "twelfth",
    18: "eighteenth",
    21: "twenty first",
    14: "fourteenth",
    16: "sixteenth",
}


def find(pattern, text):
    m = re.search(rf"\b(?:{pattern})\b", text, re.IGNORECASE)
    return m.group() if m else None


def clock_matches(text):
    pattern = (
        r"\b(1[0-9]|2[0-3]|0?[1-9]|"
        + "|".join(NUMS[1:])
        + r")(?:[:.](\d\d)|(\d\d)(?=\s*[ap]\.?\s*m)"
        # Preserve the original quote when Whisper splits the minute digits.
        + r"|[ -](\d)[ -](\d)[ -]?(?=[ap]\.?[ -]?m\b))?(?:\s*o'clock)?"
        + r"\s*([ap]\.?[ -]?m\.?|in the (?:morning|afternoon|evening)|at night)?\b"
    )
    for m in re.finditer(pattern, text, re.IGNORECASE):
        # Skip counts in common introductions and avoid treating "one thirty" as one.
        if re.match(
            r"(?:afternoon |morning )?(?:things|events|activities|classes|sessions|talks|workshops|performances|of)\b",
            text[m.end() :],
            re.IGNORECASE,
        ):
            continue
        if re.search(
            r"\b(?:quarter|half) (?:past|to) $", text[: m.start()], re.IGNORECASE
        ):
            continue
        if re.match(
            r"(?:thirty|fifteen|forty|twenty|ten|five|45|15|30|20|10|05)\b",
            text[m.end() :],
            re.IGNORECASE,
        ):
            continue
        raw, minutes, compact, tens, ones, period = m.groups()
        if tens is not None:
            minutes = tens + ones
        h = int(raw) if raw.isdigit() else NUMS.index(raw.lower())
        suffix = "P" if h > 12 else ""
        if period:
            suffix = {
                "in the morning": "A",
                "in the afternoon": "P",
                "in the evening": "P",
                "at night": "P",
            }.get(period.lower(), period[0].upper())
            if h > 12 and suffix == "A":
                continue
        yield (
            m.start(),
            m.end(),
            h % 12 or 12,
            minutes or compact or "00",
            suffix,
            m.group().strip(),
        )


def counts_only(text, t):
    """A bare number that nothing marks as a clock time: "two business sessions", "the first one"."""
    # A match may take in the space after it.
    before, after = text[: t[0]], text[t[1] :].lstrip()
    if not re.fullmatch(r"\d{1,2}|[a-z]+", t[5], re.IGNORECASE):
        return False
    if re.match(r"(?:hours?|minutes?)\b", after, re.IGNORECASE):
        return True
    if re.search(
        r"\b(?:at|from|to|until|till|by|starts?|begins?)\s+$", before, re.IGNORECASE
    ):
        return False
    return bool(
        re.search(
            r"\b(?:first|second|third|last|next|other|this|that|which|only)\s+$",
            before,
            re.IGNORECASE,
        )
        # "One is Street Photography at 2 PM": a list, not one o'clock.
        or (t[5].lower() == "one" and re.match(r"(?:is|will)\b", after, re.IGNORECASE))
        or re.match(
            r"(?!(?:not|instead|rather|and|or|for|in|on|at|is|are|was|will|it|the|we|you|there|so|"
            r"because|sharp|today|tomorrow|then|with|to)\b)[a-z]",
            after,
            re.IGNORECASE,
        )
    )


def agrees(t, expected):
    return (
        t[2] == int(expected.split(":")[0])
        and t[3] == "00"
        and t[4] in ("", expected[-2])
    )


def negated(text, start):
    return bool(
        re.search(
            r"\b(?:not|never|isn't|won't|doesn't|is not|instead of|rather than)(?: (?:at|on|in|be|held|scheduled|start|the)){0,4}\s*$",
            text[:start].replace("’", "'"),
            re.IGNORECASE,
        )
    )


def affirmed(pattern, text):
    for match in re.finditer(rf"\b(?:{pattern})\b", text, re.IGNORECASE):
        if not negated(text, match.start()):
            return match.group()
    return None


def schedule(q, text):
    sheet = q["sheet"]
    rows = sheet["rows"]
    checks = []
    ambiguous = find("or|either|maybe|possibly", text)
    if q["number"] == 8:
        month, day = sheet["date"].split()
        ordinal = DATES[int(day)].replace(" ", "[ -]")
        date = rf"{month}\s+(?:the )?(?:{day}(?:st|th)?|{ordinal})|(?:{ordinal}|{day}(?:st|th)?) of {month}"
        dates = re.findall(
            r"\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\b(?=\s+(?:\d|the|\w+th|twenty))",
            text,
            re.IGNORECASE,
        )
        checks.append((sheet["date"], None if len(dates) > 1 else affirmed(date, text)))
        checks.append((sheet["venue"], affirmed(re.escape(sheet["venue"]), text)))
    elif q["number"] == 9:
        expected = rows[1][0]
        times = [t for t in clock_matches(text) if not counts_only(text, t)]
        asserted = [t for t in times if not negated(text, t[0])]
        corrected = (
            asserted[0]
            if asserted and all(agrees(t, expected) for t in asserted)
            else None
        )
        rejected = find(
            "no|not|instead|incorrect|wrong|actually|rather|isn't|doesn't", text
        )
        if find("yes|correct|right", text) and not rejected:
            corrected = None
        if any(
            find(re.escape(event), text) for _, event in rows if event != rows[1][1]
        ):
            corrected = None
        checks = [
            (rows[1][1] + " · " + expected, corrected[5] if corrected else None),
            ("잘못된 전제 바로잡기", (rejected or corrected[5]) if corrected else None),
        ]
    else:
        # Pair time and event in either spoken order; a bag of names and times
        # would incorrectly accept a schedule with the times reversed.
        events = []
        for expected, name in rows[2:]:
            pat = re.escape(name).replace(r"\ ", r"(?:,\s*|[ -])")
            for m in re.finditer(rf"\b{pat}\b", text, re.IGNORECASE):
                events.append((m.start(), m.end(), name))
        events.sort()
        times = list(clock_matches(text))
        if len(times) != len(events):
            times = [t for t in times if not counts_only(text, t)]
        for expected, name in rows[2:]:
            evidence = None
            if len(events) == len(times):
                for i, (event, t) in enumerate(zip(events, times)):
                    if event[2] != name or not agrees(t, expected):
                        continue
                    start, end = min(event[0], t[0]), max(event[1], t[1])
                    if any(
                        start < other[0] < end
                        for other in events + times
                        if other not in (event, t)
                    ):
                        continue
                    if (
                        end - start <= 75
                        and not negated(text, start)
                        and not find("not|never|isn't|won't|doesn't", text[start:end])
                    ):
                        evidence = text[start:end].strip()
            checks.append((name + " · " + expected, evidence))
    if ambiguous or (
        q["number"] != 8
        and find("past|quarter|half|around|approximately|roughly", text)
    ):
        return [(label, None) for label, _ in checks]
    return checks


def supported_cue(key, text):
    match = find(CUES[key], text)
    if not match or key not in ("사례", "이유", "주장", "선택"):
        return match
    if key == "주장":
        if find("I agree", text) and find("I disagree", text):
            return None
        if match.lower() in {"i agree", "i disagree"}:
            return match
    # A bare connective is not evidence of a reason or example.
    tail = text[text.lower().index(match.lower()) + len(match) :]
    clause = re.split(
        r"[.!?;]|\bfor (?:example|instance)\b", tail, 1, flags=re.IGNORECASE
    )[0]
    if not words(clause) or (
        key in ("이유", "사례")
        and len(words(clause)) < 2
        and match.lower() in {"for example", "for instance", "because", "since"}
    ):
        return None
    return match


def requirements(q, text):
    s, n = q["set"] - 1, q["number"]
    if n in (8, 9, 10):
        return schedule(q, text)
    if n in (3, 4):
        _scene, *patterns = PHOTOS[s * 2 + n - 3]
        matches = []
        for label, pat in zip(["인물", "행동", "대상", "세부 사물", "공간"], patterns):
            suffix = "" if label == "행동" else "(?:es|s)?"
            value = None
            for clause in re.split(r"[.!?;]", text):
                if find("not|no|never|isn[’']t|aren[’']t|without", clause):
                    continue
                hit = find(f"(?:{pat}){suffix}", clause)
                if not hit:
                    continue
                if label == "행동":
                    # Only credit actions accompanied by a compatible subject.
                    start = clause.lower().index(hit.lower())
                    # Require a local subject-action-object relation. Do not
                    # borrow an object or person from a different sentence.
                    before, after = clause[:start], clause[start + len(hit) :]
                    subject = find(patterns[0], before)
                    if not subject:
                        continue
                    between = before[
                        before.lower().index(subject.lower()) + len(subject) :
                    ]
                    if not re.fullmatch(
                        r"\s*(?:(?:wearing|in|with) (?:an? )?(?:[a-z-]+ )?(?:apron|glasses|life jackets?|uniform|hat|gloves?|vest)\s*)?(?:(?:is|are)\s*)?(?:\w+ly\s*)?",
                        between,
                        re.IGNORECASE,
                    ):
                        continue
                    if not find(
                        f"(?:{patterns[2]})(?:es|s)?",
                        re.split(
                            r"[,;]|\b(?:and|while|but|although|whereas|because|about|beside|near|behind|next to)\b",
                            after,
                            1,
                            flags=re.IGNORECASE,
                        )[0],
                    ):
                        continue
                value = hit
                break
            matches.append((label, value))
        return matches
    if n == 11:
        topic = OPINIONS[s][2]
        criteria = ["주장", "이유", "사례"]
    else:
        _, topic, *criteria = INTERVIEWS[s][n - 3]
        if n == 7:
            criteria = ["선택", "이유"]
    matches = [(k, supported_cue(k, text)) for k in criteria]
    subject = find(topic, text)
    if not subject and n == 5:
        # "By bus, about ten minutes" needs no extra verb or topic repetition.
        concrete = {"운동", "장르", "교통수단", "장치", "만드는 음식"}
        subject = next((v for k, v in matches if k in concrete and v), None)
    if n == 11 and s == 3 and subject and subject.lower() == "last":
        # Temporal "last year" alone says nothing about product durability.
        subject = find(topic.replace("|last|", "|"), text) or find(
            "lasts? longer", text
        )
    return [("주제", subject), *matches]


# Restrict subject agreement to unambiguous sentence starts. This avoids
# coordinated subjects, inverted questions and embedded subjunctives.
EXTRA_RULES = [
    (r"^(they|we|you) was", r"\1 were", "이 주어에는 과거형 were를 씁니다."),
    (
        r"^(he|she|it) (work|live|want|need|play|walk|take|use|start|run|make|drive|speak|help|visit|cook)",
        r"\1 \2s",
        "3인칭 단수 현재형은 동사에 s를 붙입니다.",
    ),
    (
        r"^(he|she) study",
        r"\1 studies",
        "자음 뒤 y로 끝나면 y를 i로 바꾸고 es를 붙입니다.",
    ),
    (
        r"^(he|she|it) (watch|teach|finish|pass)",
        r"\1 \2es",
        "이 동사의 3인칭 단수 현재형은 es로 끝납니다.",
    ),
    (
        r"^(the (?:store|museum|library|gym|bank|office|shop)) (open|close)(?= at )",
        r"\1 \2s",
        "한 곳의 운영 시간을 설명하는 현재형에는 s를 붙입니다.",
    ),
    (
        r"(can|could|must|should) to (play|ride|walk|ask|call|come|speak|meet|travel|find|tell|buy|say|read|bring|eat|study|learn)",
        r"\1 \2",
        "조동사 뒤에는 to 없이 동사원형을 씁니다.",
    ),
    (r"^I were", "I was", "일어난 일을 진술할 때 I의 과거형은 was입니다."),
    (r"^(he|she|it) go", r"\1 goes", "3인칭 단수 현재형은 goes입니다."),
    (r"^(he|she|it) like", r"\1 likes", "3인칭 단수 현재형은 likes입니다."),
]
for past, base in [
    ("took", "take"),
    ("saw", "see"),
    ("bought", "buy"),
    ("ate", "eat"),
    ("made", "make"),
    ("came", "come"),
    ("had", "have"),
    ("gave", "give"),
    ("wrote", "write"),
    ("went", "go"),
    ("did", "do"),
    ("ran", "run"),
    ("left", "leave"),
    ("paid", "pay"),
    ("met", "meet"),
    ("spent", "spend"),
    ("drove", "drive"),
    ("found", "find"),
    ("got", "get"),
]:
    EXTRA_RULES.append(
        (rf"(didn['’]t|did not) {past}", rf"\1 {base}", "did 뒤에는 동사원형이 옵니다.")
    )


def corrections(text):
    mandatory, optional = [], []
    fixed = []
    for sentence in re.split(r"(?<=[.!?])\s+", text):
        changes = []
        if re.search(r"""["“”‘]|(?:^|\s)'[^']+'""", sentence):
            fixed.append(sentence)
            continue
        for regex, replacement, reason in RULES + EXTRA_RULES:
            for m in re.finditer(rf"\b(?:{regex})\b", sentence, re.IGNORECASE):
                if sentence[m.end() :].startswith(("-", "–")):
                    continue
                if m.start() == 0 and sentence.endswith("?") and regex.startswith("^"):
                    continue
                if regex.startswith("(discuss") and re.match(
                    r"\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|\w+teen|\w+ty|a|an|half|several)\b",
                    sentence[m.end() :],
                    re.IGNORECASE,
                ):
                    continue
                if re.match(r"(?i)(he|she|it) have", m.group()) and m.start():
                    continue
                if subject_unclear(sentence, m):
                    continue
                if any(a < m.end() and b > m.start() for a, b, _ in changes):
                    continue
                if re.search(
                    r"\b(?:and|or|did|could|would|might|does|let|help|will|should|can)\s+$",
                    sentence[: m.start()],
                    re.IGNORECASE,
                ):
                    continue
                if re.match(
                    r"(?i)(can|could|must|should) to ", m.group()
                ) and not re.search(
                    r"^(?:I|we|they|you|he|she|it) $",
                    sentence[: m.start()],
                    re.IGNORECASE,
                ):
                    continue
                new = m.expand(replacement)
                detail = {
                    "source": m.group(),
                    "replacement": new,
                    "reason": reason,
                    "sentence": sentence,
                }
                if regex in ("very very", "in my opinion I think"):
                    optional.append(detail)
                else:
                    mandatory.append(detail)
                    changes.append((m.start(), m.end(), new))
        for a, b, new in sorted(changes, reverse=True):
            sentence = sentence[:a] + new + sentence[b:]
        fixed.append(sentence)
    corrected = " ".join(fixed)
    if re.search(r'["“”‘]', corrected):
        return mandatory, optional, corrected, corrected
    # Keep clause-final answers and comparisons ("as tall as I am") intact.
    spoken = spoken_version(corrected)
    for edit in optional:
        spoken = spoken.replace(edit["source"], edit["replacement"])
    # Contractions cannot stand alone at the end of a clause ("Yes, I am.").
    spoken = re.sub(r"\bI'm(?=[.,!?]|$)", "I am", spoken)
    spoken = re.sub(r"\bI'd(?=[.,!?]|$)", "I would", spoken)
    return mandatory, optional, corrected, spoken


def assess(key, text, safe, metrics, words_timed, *, support=None):
    q = BANK[key]
    n = q["number"]
    out = {
        "status": "withheld",
        "checks": [],
        "grammar": [],
        "style": [],
        "corrected": "",
        "spoken": "",
        "notes": [],
        "repeated": [],
        "reading": None,
        "coverage": None,
        "active": None,
    }
    if n > 2 and support and safe != text:
        # A partial transcript can support a local observation. Never use
        # different sentences to repair a missing event/time or entity/action.
        observations = {}
        for view, source in support.views.items():
            if "…" in view and n in (8, 9, 10):
                # In schedules, any gap can change an event or a clock value.
                continue
            for label, quote in requirements(q, view):
                if quote and quote in source and "…" not in quote:
                    observations.setdefault(label, quote)
        if observations:
            out["checks"] = [{"label": k, "quote": v} for k, v in observations.items()]
            out["status"] = "partial"
    if n > 2 and words(safe) in (
        ["because"],
        ["and"],
        ["but"],
        ["um"],
        ["uh"],
        ["for", "example"],
    ):
        out["notes"].append(
            "연결어나 머뭇거림만 확인했습니다. 답변을 끝까지 말해 보세요."
        )
        return out
    if not safe:
        if out["checks"]:
            out["notes"].append(
                "확실하게 들린 부분의 단서만 표시합니다. 전체 충족 여부는 보류합니다."
            )
            return out
        out["notes"].append(
            "발화나 전사 근거가 부족합니다. 녹음과 자동 전사를 먼저 확인하세요."
        )
        return out
    partial = safe != text
    tokens = words(safe)
    counts = Counter(w for w in tokens if len(w) > 3)
    phrases = Counter(" ".join(pair) for pair in itertools.pairwise(tokens))
    out.update(
        status="partial" if partial else "checked",
        repeated=[
            f"{w} × {n}"
            for w, n in list(counts.items()) + list(phrases.items())
            if n >= 3
        ][:8],
    )
    if partial:
        out["notes"].append(
            "문법은 신뢰할 수 있는 문장만 검토했습니다. 전체 요구 충족 판단은 보류합니다."
        )
    if words_timed:
        out["active"] = round(
            sum(max(0, w["end"] - w["start"]) for w in words_timed), 2
        )
    if n <= 2:
        if not partial:
            diff = reading(q["prompt"], text)
            out.update(reading=diff, coverage=not diff["changes"])
        out["notes"].append(
            "전사 차이는 발음 오류를 뜻하지 않습니다. 원문과 녹음을 대조하세요."
        )
        for a, b in itertools.pairwise(words_timed):
            if b["start"] - a["end"] >= 0.7:
                out["notes"].append(
                    f"{a['word'].strip()} 뒤 {b['start'] - a['end']:.1f}초 공백 · 문장 경계와 비교하세요."
                )
        return out
    checks = requirements(q, safe) if not partial else []
    if not partial:
        out["clarity"] = reliability.clarity(text)
        out["checks"] = [{"label": k, "quote": v} for k, v in checks]
        out["coverage"] = all(bool(v) for _, v in checks)
    grammar, style, corrected, spoken = corrections(safe)
    out.update(grammar=grammar, style=style, corrected=corrected, spoken=spoken)
    if partial:
        # Omitted sentences may contain a negation or reverse the stance.
        out.update(corrected="", spoken="")
        return out
    if not out["coverage"] and n in (3, 4, 8, 9, 10):
        out["spoken"] = ""
        out["notes"].append(
            "사진이나 일정표와 대조하지 못한 내용이 있어 추천 답변을 보류합니다."
        )
    if n in (3, 4):
        scene = PHOTOS[(q["set"] - 1) * 2 + n - 3][0]
        out["notes"].append(
            "사진 확인 기준 · "
            + scene
            + ". 표현 단서만 대조하며 인물과 동작의 연결은 직접 확인하세요."
        )
    if n in (5, 6, 7, 11):
        out["notes"].append(
            "경험의 진위나 입장에 점수를 매기지 않습니다. 첫 문장에서 질문에 직접 답했는지 들어보세요."
        )
    if n in (7, 11):
        sequence = [(safe.lower().index(v.lower()), k) for k, v in checks[1:] if v]
        if sequence:
            out["notes"].append(
                "발화 순서 · " + " → ".join(k for _, k in sorted(sequence))
            )
        missing = [k for k, v in checks[1:] if not v]
        if missing:
            out["notes"].append(
                missing[0]
                + " 단서를 찾지 못했습니다. 연결어 뒤에 구체적인 내용을 이어 말했는지 확인하세요."
            )
        elif n == 11:
            out["notes"].append(
                "이유가 주장을 뒷받침하고 사례가 그 이유를 보여 주는지 확인하세요. 표현 순서만으로 논리적 타당성을 판정하지 않습니다."
            )
        if find("I agree", safe) and find("I disagree", safe):
            out["notes"].append(
                "찬반 표현이 모두 나옵니다. 마지막까지 내 입장이 명확한지 확인하세요."
            )
    if n in (8, 9, 10):
        out["notes"].append(
            "자료와 다른 값이 있는지 확인하세요. 시각과 행사명은 함께 말하세요."
        )
    if (
        not re.search(
            r"\b(?:am|is|are|was|were|have|has|can|will|would|should|\w+ed)\b",
            safe,
            re.IGNORECASE,
        )
        and not find(
            "go|read|run|swim|walk|cook|work|play|eat|ride|take|like|prefer|make|use",
            safe,
        )
        and len(tokens) < 5
    ):
        out["notes"].append(
            "짧은 구절입니다. 주어와 동사가 있는 문장으로 다시 말해 보세요."
        )
    if out["spoken"] and out["active"] and out["active"] >= 2:
        budget = int(
            len(tokens) * q["seconds"] * 0.85 / max(out["active"], metrics["seconds"])
        )
        if metrics["seconds"] > q["seconds"] + 1 and len(words(spoken)) > budget:
            # Only remove hesitation or verbatim restarts. Never discard reasons,
            # negations or examples to meet a guessed word budget.
            compact = re.sub(r"(?i)\b(?:um+|uh+|erm+)[, ]+", "", spoken)
            compact = re.sub(
                r"(?i)\b(I think|I would|I prefer|we should),? \1\b", r"\1", compact
            )
            out["spoken"] = compact
            budget = max(1, budget)
            out["notes"].append(
                f"현재 속도로는 약 {budget}단어를 목표로 하세요. 의미가 바뀌지 않도록 직접 줄여 보세요."
            )
    return out


def reconcile(question, first, alternate):
    """Never stitch words, copy the prompt or replace a disagreement."""
    if not first["uncertain"] or not first["words"]:
        return first
    if first["text"].casefold().split() != alternate["full_text"].casefold().split():
        return first
    second = evaluate(question, alternate, first["metrics"], task=assess)
    if second["task"]["status"] != "checked" or second["uncertain"]:
        return first
    second["review"]["state"] = "agreed"
    second["task"]["notes"].append(
        "동일 녹음을 다시 인식해 전사 일치와 단어 신뢰도를 확인했습니다."
    )
    return second
