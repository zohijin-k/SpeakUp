"""Résumé reading and the stored part of an interview session.

The uploaded file and its text are only returned to the learner's browser: nothing here
writes them to disk, to the database or to a log.
"""

import json
import re
import subprocess
import sys
import unicodedata

MAX_BYTES, MAX_PAGES, MAX_CHARS = 10 * 1024 * 1024, 30, 20000


class UnreadableResume(ValueError):
    """The message is shown to the learner."""


def tidy(text: str) -> str:
    # macOS writes Korean as separate jamo. Join them so words can be compared.
    text = unicodedata.normalize("NFC", text).replace("\u00a0", " ").replace("\r\n", "\n").replace("\r", "\n")
    text = "".join(c for c in text if c == "\n" or unicodedata.category(c)[0] != "C")
    rows = [re.sub(r"[ \t]+", " ", row).strip() for row in text.split("\n")]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(rows)).strip()


def unwrap(text: str) -> str:
    """A PDF ends a row at the margin, often inside a Korean word. Put such rows back together."""
    size = lambda row: sum(2 if ord(c) > 0x1100 else 1 for c in row)
    rows = text.split("\n")
    margin = max(map(size, rows), default=0) * 0.86
    out: list[str] = []
    wrapped = False
    for row in rows:
        starts_item = re.match(r"[•·▪■□●○*▶-]|\d{1,2}[.)]\s", row)
        if wrapped and row and not starts_item:
            # One stray syllable is the end of the word above, unless it is a word of its own.
            out[-1] += row if re.match(r"(?![때및등약총수것중후전시])[가-힣](?:[\s.,]|$)", row) else " " + row
        else:
            out.append(row)
        wrapped = size(row) >= max(margin, 40) and not re.search(r"[.!?:]$", row)
    return "\n".join(out)


def read_resume(data: bytes) -> dict:
    if len(data) > MAX_BYTES:
        raise UnreadableResume("10MB 이하의 PDF를 올려 주세요.")
    if b"%PDF-" not in data[:1024]:
        raise UnreadableResume("PDF 파일만 읽을 수 있어요. 다른 형식은 내용을 복사해 붙여넣어 주세요.")
    # A separate process: a broken file cannot stop the server or a running analysis.
    try:
        done = subprocess.run([sys.executable, "-I", __file__], input=data, capture_output=True, timeout=25)
        read = json.loads(done.stdout)
    except (subprocess.TimeoutExpired, ValueError) as error:
        raise UnreadableResume("이 PDF를 읽지 못했어요. 내용을 복사해 붙여넣어 주세요.") from error
    if read.get("locked"):
        raise UnreadableResume("암호가 걸린 PDF예요. 암호를 풀거나 내용을 붙여넣어 주세요.")
    text = "\n".join(unwrap(tidy(page)) for page in read["parts"]).strip()
    if len(re.findall(r"[가-힣A-Za-z]", text)) < 30:
        raise UnreadableResume("글자를 찾지 못했어요. 스캔한 이미지 PDF라면 내용을 직접 붙여넣어 주세요.")
    trimmed = len(read["parts"]) < read["pages"] or len(text) > MAX_CHARS
    return {"text": text[:MAX_CHARS], "pages": read["pages"], "trimmed": trimmed}


def stored(value) -> dict | None:
    """Only the company, the role and the chosen questions are kept with a session."""
    if value is None:
        return None
    if not isinstance(value, dict) or not isinstance(value.get("questions"), list):
        raise ValueError("interview")
    text = lambda source, key, limit: str(source.get(key) or "").strip()[:limit]
    questions = [
        {
            "question": text(q, "question", 300),
            "source": text(q, "source", 300) if q.get("basis") in ("resume", "posting") else "",
            **({"match": text(q, "match", 100)} if q.get("match") and q.get("basis") == "resume" else {}),
            "basis": q.get("basis") if q.get("basis") in ("resume", "posting") else "common",
        }
        for q in value["questions"][:12]
        if isinstance(q, dict) and text(q, "question", 300)
    ]
    if not questions:
        raise ValueError("interview questions")
    return {"company": text(value, "company", 60), "role": text(value, "role", 60), "questions": questions}


def _read_pages() -> dict:
    import pypdfium2

    try:
        document = pypdfium2.PdfDocument(sys.stdin.buffer.read())
    except pypdfium2.PdfiumError as error:
        if "password" in str(error).lower():
            return {"locked": True}
        raise
    parts: list[str] = []
    for i in range(min(len(document), MAX_PAGES)):
        parts.append(document[i].get_textpage().get_text_bounded())
        if sum(map(len, parts)) > MAX_CHARS:
            break
    return {"pages": len(document), "parts": parts}


if __name__ == "__main__":
    print(json.dumps(_read_pages()))
