"""Original SpeakUp English interviews, v1. Order is stable within each topic."""

from pathlib import Path

KINDS = {
    "intro": "자기소개와 기본 정보",
    "describe": "인물·장소·사물 묘사",
    "routine": "일상과 습관",
    "past": "과거 경험",
    "event": "기억에 남는 사건",
    "compare": "변화와 비교",
    "ask": "상황별 질문",
    "role": "롤플레이",
    "solve": "문제 해결",
    "opinion": "의견과 근거",
}
GUIDES = {
    "intro": "자신을 소개하는 말에 실제 관심사나 일상을 연결해 보세요.",
    "describe": "어떤 대상인지 짚고 눈앞에 그려지는 특징을 골라 보세요.",
    "routine": "반복되는 행동을 언제 또는 어떤 상황에서 하는지 떠올려 보세요.",
    "past": "일어난 일과 그때의 구체적인 행동을 과거 시제로 말해 보세요.",
    "event": "어떤 일이 있었고 그 뒤에 무엇이 달라졌는지 순서대로 짚어 보세요.",
    "compare": "같은 기준으로 두 대상을 살펴보고 차이나 공통점을 연결해 보세요.",
    "ask": "상대의 답을 들으면 실제로 필요한 정보를 얻을 수 있을까요?",
    "role": "상대에게 직접 말하듯 목적에 맞게 부탁하거나 제안해 보세요.",
    "solve": "무엇이 잘못됐는지 알리고 상대가 받아들일 만한 대안을 찾아보세요.",
    "opinion": "입장을 뒷받침할 근거나 구체적인 사례를 생각해 보세요.",
}


def catalog():
    bank = {}
    for block in (
        Path(__file__).with_name("interviews.txt").read_text().strip().split("\n\n")
    ):
        header, *rows = block.splitlines()
        key, topic, group = header.split("|")
        for i, row in enumerate(rows, 1):
            level, kind, first, second, prompt = row.split("|")
            qid = f"op-{key}-{i:02}"
            bank[qid] = {
                "question_id": qid,
                "version": 1,
                "language": "en",
                "topic": topic,
                "subtopic": first,
                "question_type": kind,
                "label": KINDS[kind],
                "difficulty": int(level),
                "survey_tags": [group, topic],
                "prompt": prompt,
                "audio_asset": f"/opic/{qid}-v1.mp3",
                "cluster_id": key,
                "expected_communicative_tasks": [first, second],
                "evaluation_guidelines": GUIDES[kind],
                "provenance": "SpeakUp Phase 5 · original AI-authored practice scenario · Piper LJ Speech",
            }
    return bank


BANK = catalog()
