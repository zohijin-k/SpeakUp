"""Conservative, inspectable feedback. Missing evidence is not a factual verdict."""

import itertools
import re
from collections import Counter
from difflib import SequenceMatcher

from english import RULES, spoken_version
from toeic_bank import BANK, INTERVIEWS, OPINIONS

# Facts checked against the final local photographs, in photo-N order.
PHOTOS = [
    (
        "a woman arranging flowers in a shop",
        "woman|lady|florist",
        "arrang(?:e|es|ing|ed)|mak(?:e|es|ing)|hold(?:s|ing)?|put(?:s|ting)?|work(?:s|ing)? with",
        "flower|bouquet|sunflower",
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
        "bicycle|bike|wheel|tire",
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
    "소요 시간": "minutes?|hours?|half an hour|seconds?",
    "최근 시점": "last|yesterday|ago|today|never|when I|recently|in [0-9]{4}|since",
    "목적지": "to (?:the |a )?\\w+|home|downtown|never",
    "빈도": "every|daily|weekly|weekends?|often|usually|sometimes|always|rarely|never|once|twice|times|days|occasionally",
    "만드는 음식": "(?:make|cook|prepare|bake) (?!at |every |on |with |for |in |daily|often|twice|once)\\w+|pasta|rice|soup|salad|eggs?|chicken|pizza|noodles",
    "배운 대상": "mother|father|mom|dad|parents?|teacher|myself|family|friend|grandmother|videos?|online|class|youtube",
    "장치": "laptop|computer|desktop|tablet|phone|smartphone|ipad|macbook",
    "상대": "with (?:my |a )?\\w+|friend|mother|client|boss|family|colleague",
    "장르": "fiction|novels?|romance|mystery|fantasy|history|comics?|biographies|science|nonfiction|adventure|thrillers?",
    "장소": "home|outside|outdoors|park|gym|library|bed|room|cafe|train|bus|office|school|beach|pool|studio|at [a-z]+",
    "시간대": "morning|evening|night|afternoon|bedtime|before|after|noon|o'clock",
    "운동": "run|running|walk|walking|jog|jogging|swim|swimming|yoga|weights|soccer|tennis|cycling|basketball|pilates|gym|hiking|workout",
    "선택": "prefer|rather|choose|pick|like|better|want|would|I'd|my choice",
    "주장": "I (?:think|feel|believe|prefer|agree|disagree|support|oppose|do not|don't|would)|should|shouldn't|in my opinion|better|more important|less important",
    "이유": "because|since|reason|so that|helps?|saves?|allows?|makes?|due to|as a result|in order to",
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
        + r")(?:[:.](\d\d)|(\d\d)(?=\s*[ap]\.?\s*m))?(?:\s*o'clock)?"
        + r"\s*([ap]\.?\s*m\.?|in the (?:morning|afternoon|evening)|at night)?\b"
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
        raw, minutes, compact, period = m.groups()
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


def agrees(t, expected):
    return (
        t[2] == int(expected.split(":")[0])
        and t[3] == "00"
        and t[4] in ("", expected[-2])
    )


def negated(text, start):
    return bool(
        re.search(
            r"\b(?:not|never|isn't|won't|doesn't|is not|instead of|rather than)(?: (?:at|on|in|be|start|the)){0,4}\s*$",
            text[:start],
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
    if q["number"] == 8:
        month, day = sheet["date"].split()
        ordinal = DATES[int(day)].replace(" ", "[ -]")
        date = rf"{month}\s+(?:the )?(?:{day}(?:st|th)?|{ordinal})|(?:{ordinal}|{day}(?:st|th)?) of {month}"
        checks.append((sheet["date"], affirmed(date, text)))
        checks.append((sheet["venue"], affirmed(re.escape(sheet["venue"]), text)))
    elif q["number"] == 9:
        expected = rows[1][0]
        times = list(clock_matches(text))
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
    return checks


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
                if find("not|no|never|isn't|aren't", clause):
                    continue
                hit = find(f"(?:{pat}){suffix}", clause)
                if not hit:
                    continue
                if label == "행동":
                    # Only credit actions accompanied by a compatible subject.
                    subject = patterns[0] + "|he|she|they|person|someone"
                    if not find(subject, clause[: clause.lower().index(hit.lower())]):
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
    return ([("주제", find(topic, text))] if n in (5, 6, 7, 11) else []) + [
        (k, find(CUES[k], text)) for k in criteria
    ]


def corrections(text):
    mandatory, optional = [], []
    fixed = []
    for sentence in re.split(r"(?<=[.!?])\s+", text):
        changes = []
        for regex, replacement, reason in RULES:
            for m in re.finditer(rf"\b(?:{regex})\b", sentence, re.IGNORECASE):
                if any(a < m.end() and b > m.start() for a, b, _ in changes):
                    continue
                if re.search(
                    r"\b(?:and|or|did|could|would|might|does|let|help|will|should|can)\s+$",
                    sentence[: m.start()],
                    re.IGNORECASE,
                ):
                    continue
                if re.search(
                    r"\b(?:that|which|who|whether|what|how|why)\s+$",
                    sentence[: m.start()],
                    re.IGNORECASE,
                ) and re.match("(?i)(?:he|she|it) have", m.group()):
                    continue
                if re.match(r"(?i)(can|could) to ", m.group()) and not re.search(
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
    spoken = spoken_version(corrected)
    for edit in optional:
        spoken = spoken.replace(edit["source"], edit["replacement"])
    # Contractions cannot stand alone at the end of a clause ("Yes, I am.").
    spoken = re.sub(r"\bI'm(?=[.,!?]|$)", "I am", spoken)
    spoken = re.sub(r"\bI'd(?=[.,!?]|$)", "I would", spoken)
    return mandatory, optional, corrected, spoken


def assess(key, text, safe, metrics, words_timed):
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
    if not safe:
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
            "불확실한 문장은 제외했습니다. 전체 요구 충족 판단은 보류합니다."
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
    checks = requirements(q, safe)
    out["checks"] = [{"label": k, "quote": v} for k, v in checks]
    if not partial:
        out["coverage"] = all(bool(v) for _, v in checks)
    grammar, style, corrected, spoken = corrections(safe)
    out.update(grammar=grammar, style=style, corrected=corrected, spoken=spoken)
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
        and len(tokens) < 5
    ):
        out["notes"].append(
            "짧은 구절입니다. 주어와 동사가 있는 문장으로 다시 말해 보세요."
        )
    if out["active"] and out["active"] >= 2:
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
