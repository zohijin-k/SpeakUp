import os
import sys
import json
import httpx
from unittest.mock import patch

os.environ["LLM_PROVIDER"] = "ollama"
from services.coach.app import main
from fastapi.testclient import TestClient

question = "제 발표 속도는 어떤가요?"
client = TestClient(main.app)
for repetitions in [0, 1, 3, 5]:
    payload = dict(
        kind="content",
        situation="발표",
        payload=dict(manual=True, segment=question),
        context=dict(
            session_elapsed_s=12,
            speech_windows=[
                dict(
                    t=10,
                    seconds=10,
                    text="오늘 아침에 저는 버스를 타고 학교에 갔습니다. " * repetitions,
                )
            ]
            if repetitions
            else [],
        ),
    )

    async def invalid(*args, **kwargs):
        return httpx.Response(
            200,
            request=httpx.Request("POST", "http://localhost"),
            json={
                "message": {
                    "content": json.dumps(
                        {"practice_advice": "속도가 너무 빠르니 3초 동안 멈추세요."}
                    )
                }
            },
        )

    with patch.object(httpx.AsyncClient, "post", invalid):
        response = client.post("/agent-feedback", json=payload)
        print(repetitions, response.status_code, response.json())
        if sys.argv[1] == "before":
            assert response.status_code == 502
        else:
            assert (
                response.status_code == 200
                and "3초 동안" not in response.json()["message"]
            )
            assert response.json()["evidence"]["source"] == "rule"
