"""High-specificity checks for commonly confused facets, not answer keys."""

# A request for two distinct pieces of information can share one sentence.
# Requiring both the request act and a local content cue prevents an unrelated
# question from serving as the evidence for both facets.
TIME = r"when|time|hour|morning|evening|night|afternoon|noon|dawn|sunrise|sunset|weekends?|every|daily|weekly|usually|before|after|while|during|on my way|[a-z]+days?|\d+"
COST = r"how much|costs?|prices?|rates?|charge|pay|fees?|fares?|per day|expensive|free|per hour"
ASK = {
    "home": (TIME + "|date|move", "furniture|furnished|bed|desk|sofa|chair"),
    "school": (
        TIME + "|start|begin",
        "who|join|level|requirements?|enroll|sign up|beginners?|eligible|experience|need",
    ),
    "work": (TIME + "|shift|start|finish", "wear|dress|uniform|clothes|attire"),
    "film": ("subtitles?|captions?|subtitled", "seats?|available|left|tickets?"),
    "music": (COST, TIME + "|return|back|due|keep"),
    "shopping": (
        "sizes?|larger|smaller|medium|fit",
        "colou?rs?|red|blue|green|black|white|shades?",
    ),
    "cafe": (TIME + "|open|close", "outside|outdoors?|terrace|patio|garden"),
    "park": ("where|start|entrance|begin|find", TIME + "|long|duration|minutes"),
    "bike": (COST, "helmets?|head protection|protective gear|headgear|protect my head"),
    "local": ("where|meet|from|departure|pickup", TIME + "|return|back|end"),
    "abroad": ("gate|where|directions?", TIME + "|board|boarding"),
    "stay": ("available|copy|stock|borrow|have", TIME + "|keep|long|return|due"),
    "transit": (
        COST + "|ticket fee",
        "transfer|switch|nonstop|stay on|connections?|direct|straight through|change (?:trains?|buses|lines?)|another (?:train|bus)",
    ),
    "phone": (COST, TIME + "|long|soon|ready|take"),
    "health": (TIME + "|meet|start", "bring|need|prepare|wear|equipment|mat"),
    "green": (TIME + "|date|pick up", "where|place|location|outside|leave|put"),
    "friends": (
        "where|location|address|place",
        "bring|guest|invite|come along|someone|plus one",
    ),
}

# Other labels with a specific semantic focus. Missing anchors mean withhold.
FACETS = {
    # A time expression on its own cannot establish a second action.
    "반복하는 활동": (
        r"walk(?:s|ing)?|jog(?:s|ging)?|run(?:s|ning)?(?! out| low)|cycl(?:e|ing)|rid(?:e|ing)"
        r"|read(?:s|ing)?|play(?:s|ing)?|watch(?:ing)?|meet(?:ing)?|exercise|sit(?:ting)?"
        r"|picnic|skat(?:e|ing)|stroll(?:ing)?|relax(?:ing)?|feed|practice|throw|hang out"
        r"|work out|badminton|tennis|basketball|soccer|take (?:photos|pictures|a walk)"
    ),
    "영수증 없는 불량품": r"broken|broke|faulty|stopped|failed|doesn.t work|not work|defect(?:ive)?|damaged|leaks?|won.t turn on",
    "준비 운동": r"warm\w*|stretch\w*|walk\w*|jog\w*|movements?|lift\w*|squats?|jump\w*|lunges?|roll\w*|laps?|skip\w*|push.?ups?|bend\w*|rotate|loosen|start with|begin with",
    "편한 공간": "room|home|place|spot|comfortable|cozy|cosy|favorite|relax|sofa|couch|bedroom|kitchen|balcony",
    "좌석 선호 전달": "sit|seat|near|by|next to|beside|at the|window|booth|corner|outside|terrace|prefer|quiet",
    "선물 포장 요청": r"wrap(?:ped|ping)?|gift bag|gift box|gift[ -]wrap(?:ped|ping)?|package (?:it|this)",
    "가격표 처리": r"tags?|price|label|sticker",
    "음악 듣는 때": TIME,
    "공원 방문 시간": TIME,
    "운동 빈도": TIME
    + "|twice|once|often|rarely|sometimes|never|a week|a month|times per",
    "중복 결제 신고": "charged|charges|twice|duplicate|bill|payment|double",
    "연습실 사용 충돌": "same|booked|reservation|overlap|both|conflict|room",
    "기기 사용": "phone|headphones|earbuds|earphones|headset|speakers?|radio|laptop|stream|streaming|computer|tablet|stereo|bluetooth|player|app|spotify|youtube",
}


def cues(q, request):
    names = q["expected_communicative_tasks"]
    kind = q["question_type"]
    if kind == "ask":
        # english.semantic applies a word boundary on each end.
        return [
            (
                k,
                rf"^(?=[\s\S]*?(?:\b(?:{request})\b|[?]$))(?=[\s\S]*?\b(?:{content})\b)[a-z]+",
            )
            for k, content in zip(names, ASK[q["cluster_id"]], strict=True)
        ]
    result = [(k, FACETS.get(k, "[a-z]+")) for k in names]
    if kind == "solve":
        result[1] = (
            names[1],
            r"can|could|may|would|let|shall|should|please|suggest|instead|how about|need|want|arrange|possible|try|option|alternative|if|perhaps|offer|change|propose|agree|why don|what about",
        )
    return result
