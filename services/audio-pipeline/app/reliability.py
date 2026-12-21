"""Evidence boundaries for the two exam modes. Never fill a gap from a prompt."""

import re
from dataclasses import dataclass, field

# A doubtful polarity, contrast or exception can reverse even distant claims.
REVERSAL = re.compile(
    r"\b(?:no|not|never|none|neither|nor|without|except|unless|only|instead|but|"
    r"rather|wrong|incorrect|disagree|cannot|\w+n['’]?t)\b",
    re.IGNORECASE,
)


def trusted(word):
    return isinstance(word.get("prob"), (int, float)) and 0.55 <= word["prob"] <= 1


@dataclass
class Evidence:
    # Exact contiguous strings for grammar. A masked view is only for task selection.
    clean: list[str] = field(default_factory=list)
    views: dict[str, str] = field(default_factory=dict)
    regions: list[dict] = field(default_factory=list)
    state: str = "clear"

    def info(self):
        return {"state": self.state, "regions": self.regions}


def inspect(text, words, metrics, aligned, confidence, *, verified_quiet=False):
    evidence = Evidence()
    if metrics.get("volume") is None and not verified_quiet:
        return Evidence(state="quiet" if metrics.get("weak_signal") else "silent")
    if not re.search("[a-z0-9]", text, re.IGNORECASE):
        return Evidence(state="undecoded")
    if not aligned or not words:
        return Evidence(state="unaligned")
    if (not verified_quiet and metrics["volume"] < -38) or (confidence is not None and confidence < 0.6):
        return Evidence(state="poor")

    # Same compact character coordinate system as the upstream word alignment.
    # Never locate a repeated word with str.find().
    pos = 0
    spans = []
    for word in words:
        end = pos + len("".join(word["word"].split()))
        spans.append((pos, end, word))
        pos = end
    cursor = offset = 0
    ambiguous = set()
    for sentence in re.split(r"(?<=[.!?])\s+", text):
        chars = [i for i, c in enumerate(sentence) if not c.isspace()]
        end = offset + len(chars)
        weak = []
        good = []
        while cursor < len(spans) and spans[cursor][0] < end:
            a, b, w = spans[cursor]
            if a < offset or b > end:
                return Evidence(state="unaligned")
            if trusted(w):
                good.append(w)
            else:
                weak.append((chars[a - offset], chars[b - offset - 1] + 1, w))
            cursor += 1
        offset = end
        if not weak:
            evidence.clean.append(sentence)
            evidence.views[sentence] = sentence
            continue
        # Preserve time and text of every weak word, even in excluded sentences.
        for _, _, w in weak:
            evidence.regions.append(
                {
                    "word": w["word"].strip(),
                    "start": round(w["start"], 2),
                    "end": round(w["end"], 2),
                }
            )
        if (
            len(good) < 3
            or len(weak) > max(1, len(good) // 3)
            or sum(w["prob"] for w in good) / len(good) < 0.8
            or any(w["prob"] is None or REVERSAL.search(w["word"]) for _, _, w in weak)
        ):
            continue
        view = sentence
        for a, b, w in reversed(weak):
            view = view[:a] + "…" + view[b:]
        if view in evidence.views:
            ambiguous.add(view)
        evidence.views[view] = sentence
    for view in ambiguous:
        evidence.views.pop(view, None)
    if evidence.regions:
        evidence.state = "localized" if evidence.views else "uncertain"
    elif verified_quiet:
        evidence.state = "amplified"
    return evidence


def clarity(text):
    """Ask for clarification without deciding what an ambiguous word meant."""
    for pattern, reason in [
        (
            r"\b(?:something|stuff|things)\s+(?:and|or)\s+(?:stuff|things|something)\b",
            "무엇을 가리키는지 구체적인 예를 하나 들어 보세요.",
        ),
        (
            r"\b(?:at|from)\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+or\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b",
            "시각을 하나로 정할 수 있는지 자료와 대조하세요.",
        ),
    ]:
        match = re.search(pattern, text, re.IGNORECASE)
        if match:
            return {"source": match.group(), "reason": reason}
    return None
