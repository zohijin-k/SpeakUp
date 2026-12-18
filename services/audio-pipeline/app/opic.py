"""Evidence candidates for open answers. No proficiency or correctness score."""

import re

import english
import toeic
from opic_bank import BANK
from opic_cues import cues

SIGNALS = {
    "시간 순서": r"first|next|then|later|before|after|finally|when|at first|in the end",
    "과거 표현": r"visited|learned|worked|played|traveled|travelled|stopped|decided|changed|went|had|was|were|saw|took|did|got|felt|met|found|made|drove|ate|bought|lost",
    "반복과 빈도": r"usually|often|every \w+|always|sometimes|once|twice|rarely|on weekends",
    "차이와 공통점": r"both|while|unlike|than|more|less|instead|similarly|whereas|but|same",
    "이유 연결": r"because|since|so|reason|as a result|that is why",
    "질문과 요청": r"can|could|may|would|how|when|where|what|which|do you|please|is there",
    "구체화": r"like|such as|for example|for instance|near|beside|behind|next to|in front of|there is|there are",
    "문장 연결": r"also|and|so|but|however|although|then|still|instead",
    "반복 후보": r"([a-z]+)(?:,? \1)+",
    "자기 수정 후보": r"I mean|sorry|rather|let me rephrase",
}
FOCUS = {
    "intro": ["구체화"],
    "describe": ["구체화"],
    "routine": ["반복과 빈도"],
    "past": ["과거 표현", "시간 순서"],
    "event": ["시간 순서", "과거 표현"],
    "compare": ["차이와 공통점"],
    "ask": ["질문과 요청"],
    "role": ["질문과 요청"],
    "solve": ["질문과 요청", "이유 연결"],
    "opinion": ["이유 연결", "구체화"],
}


# Restrict edits to the observed phrase. Do not complete a story for the speaker.
PHRASING = [
    (
        r"(?i)^I would like to (?=[a-z])",
        "I'd like to ",
        "대화에서 요청을 짧게 시작할 수 있어요.",
    ),
    (
        r"(?i)^I am going to (?=[a-z])",
        "I'm going to ",
        "계획을 말할 때 축약형도 자연스럽습니다.",
    ),
    (
        r"(?i)^It was very fun\b",
        "It was a lot of fun",
        "즐거웠다는 뜻을 살린 다른 표현입니다.",
    ),
    (
        r"(?i)^I go there every week\b",
        "I go there weekly",
        "같은 빈도를 더 짧게 말할 수 있어요.",
    ),
    (
        r"(?i)^I think that (?=[a-z])",
        "I think ",
        "의견을 이어 말할 때 that을 생략해도 됩니다.",
    ),
    (
        r"(?i)^Can you tell me (?=[a-z])",
        "Could you tell me ",
        "상대에게 조금 더 부드럽게 물어볼 수 있어요.",
    ),
]


def language(sentence):
    errors, edits, _, _ = toeic.corrections(sentence)
    if re.search(r'["“”‘]', sentence):
        return [], []
    modal = re.match(
        r"(?i)^(?:I|we|you|they|he|she|it) ((?:can|could|should|must) to "
        r"(?:[a-z]+))\b",
        sentence,
    )
    if modal and not errors:
        phrase = modal[1]
        # Limit the candidate to common base verbs.
        if phrase.lower().split()[-1] in {
            "play",
            "ride",
            "walk",
            "ask",
            "call",
            "come",
            "speak",
            "meet",
            "travel",
            "find",
            "tell",
            "buy",
            "say",
            "read",
            "bring",
            "eat",
            "study",
            "learn",
        }:
            errors.append(
                {
                    "source": phrase,
                    "replacement": phrase.split()[0] + " " + phrase.split()[-1],
                    "reason": "조동사 뒤에는 to 없이 동사원형을 씁니다.",
                    "sentence": sentence,
                }
            )
    if not errors:
        for regex, replacement, reason in PHRASING:
            if m := re.match(regex, sentence):
                edits.append(
                    {
                        "source": m[0].strip(),
                        "replacement": replacement.strip(),
                        "reason": reason,
                        "sentence": sentence,
                    }
                )
    return errors, edits


# Topical anchors for ambiguous situations and partial transcripts.
# A match is only permission to ask the semantic model, never a verdict.
TOPIC_CUES = {
    "start": "life personality interests enjoy hobbies family friends priorities",
    "home": "room bedroom bed chair apartment neighbors kitchen street house window lamp desk",
    "school": "study class teacher student school course exam presentation lesson",
    "work": "team work client colleague job deadline boss office project",
    "film": "show film movie scene theater play audience actor stage",
    "music": "listen song music band guitar radio singer album headphones artist",
    "shopping": "shop shopping store buy bought size sale receipt clothes price",
    "cafe": "cafe coffee meal food dish menu restaurant eat dinner lunch order tea",
    "park": "park jogging jog trail dog trees run picnic walk path bench pond tennis",
    "bike": "exercise warm sport gym ride bike cycling run workout training",
    "local": "trip travel road train beach flight drove stopped journey tour",
    "abroad": "country airport plane hotel passport flight foreign culture language",
    "stay": "holiday weekend vacation break home rest relax morning",
    "transit": "bus train stop fare subway ticket route station transfer",
    "phone": "phone app device screen technology notifications battery computer bill charged charges refund",
    "health": "sleep habit health snack yoga food tired bed clinic meals",
    "green": "environment recycling recycle bins waste plastic cups packaging",
    "friends": "friend friends together meet relationship met friendship",
}


def anchored(q, safe):
    tokens = set(re.findall("[a-z]+", safe.lower()))
    anchors = set(TOPIC_CUES.get(q["cluster_id"], "").split())
    generic = {
        "your",
        "this",
        "their",
        "that",
        "those",
        "there",
        "from",
        "please",
        "about",
        "what",
        "which",
        "with",
        "when",
        "where",
        "will",
        "cannot",
        "have",
        "were",
        "into",
        "other",
        "first",
        "both",
        "explain",
        "situation",
        "tell",
        "describe",
        "could",
        "would",
        "should",
        "suggest",
        "during",
        "without",
        "person",
        "different",
        "some",
        "need",
        "make",
        "wants",
        "plans",
        "propose",
        "after",
        "another",
    }
    anchors.update(set(re.findall("[a-z]{4,}", q["prompt"].lower())) - generic)
    return bool(tokens & anchors)


def candidates(q, safe, text):
    # Require independent topical support for incomplete transcripts and
    # problem scenarios. A generic complaint could fit many unrelated prompts.
    if safe != text or q["question_type"] == "solve" or len(safe.split()) > 25:
        return anchored(q, safe)
    return True


def assess(key, text, safe, metrics, words):
    q = BANK[key]
    kind = q["question_type"]
    tasks = q["expected_communicative_tasks"]
    sentences = [s for s in re.split(r"(?<=[.!?])\s+", safe) if s and s in text]
    # Even a plausible correction must wait for transcript confirmation.
    grammar, style = [], []
    signals = {}
    for sentence in sentences:
        errors, edits = language(sentence)
        grammar.extend(errors)
        style.extend(edits)
        for name in FOCUS[kind] + ["문장 연결", "반복 후보", "자기 수정 후보"]:
            match = re.search(rf"\b(?:{SIGNALS[name]})\b", sentence, re.IGNORECASE)
            if match:
                signals.setdefault(name, match.group())
    status = "withheld"
    evidence = {}
    if (
        sentences
        and len(safe) <= 5000
        and len(sentences) <= 64
        and candidates(q, safe, text)
    ):
        request = (
            SIGNALS["질문과 요청"]
            + "|tell me|wondering|is it|are there|do I|does|are you|will"
        )
        options = cues(q, request)
        allowed = {
            name: {
                s
                for s in sentences
                if re.search(rf"\b(?:{pattern})\b", s, re.IGNORECASE)
            }
            for name, pattern in options
        }
        picks = (
            english.semantic(q["prompt"], sentences, options)
            if any(allowed.values())
            else {}
        )
        if picks is None:
            status = "failed"
        else:
            evidence = {
                k: v
                for k, v in picks.items()
                if k in allowed and isinstance(v, str) and v in allowed[k] and v in text
            }
            status = (
                "complete"
                if len(evidence) == len(tasks) and text == safe
                else "partial"
                if evidence
                else "withheld"
            )
    return {
        "status": status,
        "evidence": evidence,
        "grammar": grammar,
        "style": style,
        "signals": signals,
        "silent": metrics.get("volume", 0) is None,
    }
