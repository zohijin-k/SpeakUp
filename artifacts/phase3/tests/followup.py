"""Check model output against the original validator and reject outline placeholders."""

import asyncio
from services.coach.app.agent import AgentTriggerRequest
from services.coach.app.local import respond
from services.coach.app.questions import check_reply

question = "그럼 방금 조언을 구체적인 예시로 보여 주세요."
request = AgentTriggerRequest(
    kind="content",
    situation="교통",
    payload=dict(manual=True, segment=question),
    context=dict(
        previous_question="제 발표 속도는 어떤가요?",
        previous_answer="의미 단위로 끊어 말해 보세요.",
        session_elapsed_s=10,
        speech_windows=[
            dict(
                t=9,
                seconds=9,
                text="오늘 저는 집 앞에서 지하철을 타고 학교에 갔습니다. " * 4,
            )
        ],
    ),
)
result = asyncio.run(respond(request))
print(result)
assert result.evidence["band"] == "빠름" and result.evidence["follow_up"]
assert result.message.count("/") >= 2
try:
    check_reply("도입부 / 주요 내용 / 마무리", question, result.evidence, "")
except ValueError:
    print("PASS placeholder rejected and example validated")
else:
    raise AssertionError("outline accepted")
