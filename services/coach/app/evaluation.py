"""Choose and rank applicable evidence. No provider writes the displayed findings."""

import asyncio
import json

import httpx

from packages.schema.grounding import catalog, render, select
from . import llm
from .rubric import load_rubric

SYSTEM = (
    "발표 연습 코치로서 목표와 가장 관련 있는 관찰을 먼저 고르세요. "
    "서로 다른 주제마다 적합한 연습을 하나씩 최대 세 개 선택하세요. "
    "choices 배열에 제공된 id만 우선순위 순으로 담아 JSON 객체로 반환하세요. /no_think"
)


def remote_completion(messages):
    # Optional existing deployments use the same validation boundary as Ollama.
    if llm.PROVIDER == "jeonbuk":
        return llm._jeonbuk_chat(messages).choices[0].message.content
    if llm.PROVIDER == "gemini":
        return (
            llm._get_gemini()
            .models.generate_content(
                model=llm.GEMINI_MODEL,
                contents=messages[1]["content"],
                config={
                    "system_instruction": SYSTEM,
                    "response_mime_type": "application/json",
                },
            )
            .text
        )
    if llm.PROVIDER == "claude":
        return (
            llm._get_claude()
            .messages.create(
                model=llm.CLAUDE_MODEL,
                system=SYSTEM,
                messages=messages[1:],
                max_tokens=180,
            )
            .content[0]
            .text
        )
    raise ValueError("unknown provider")


async def evaluate(bundle):
    evidence = catalog(bundle)
    if not evidence.choices:
        return render(bundle, [], evidence.limits)
    # With almost nothing said, what to say next comes before any other advice.
    lead = [key for key in evidence.choices if key.startswith("content.")]
    if len(lead) == len(evidence.choices):
        return render(bundle, *select(evidence, {"choices": lead})[:1], evidence.limits)
    data = {
        "scenario": load_rubric(bundle.scenario).display_name,
        "goals": bundle.focus_goals,
        "options": [
            dict(id=k, observation=v.observation, action=v.suggestion)
            for k, v in evidence.choices.items()
        ],
    }
    schema = {
        "type": "object",
        "additionalProperties": False,
        "required": ["choices"],
        "properties": {
            "choices": {
                "type": "array",
                "minItems": 1,
                "maxItems": 3,
                "items": {"type": "string", "enum": list(evidence.choices)},
            }
        },
    }
    messages = [
        {"role": "system", "content": SYSTEM},
        {"role": "user", "content": json.dumps(data, ensure_ascii=False)},
    ]
    async with httpx.AsyncClient(timeout=65) as client:
        for attempt in range(2):
            if llm.PROVIDER == "ollama":
                response = await client.post(
                    llm.OLLAMA_BASE_URL.rstrip("/").removesuffix("/v1") + "/api/chat",
                    json={
                        "model": llm.OLLAMA_MODEL,
                        "messages": messages,
                        "stream": False,
                        "think": False,
                        "format": schema,
                        "options": {"temperature": 0, "num_predict": 160},
                    },
                )
                response.raise_for_status()
            else:
                content = await asyncio.to_thread(remote_completion, messages)
            try:
                if llm.PROVIDER == "ollama":
                    content = response.json()["message"]["content"]
                answer = json.loads(content)
                if lead and isinstance(answer, dict) and isinstance(answer.get("choices"), list):
                    answer["choices"] = lead + [key for key in answer["choices"] if key not in lead]
                choices, rejected = select(evidence, answer)
                return render(bundle, choices, evidence.limits, rejected)
            except (KeyError, TypeError, ValueError):
                if attempt:
                    raise ValueError("invalid model output") from None
                messages.append(
                    {
                        "role": "user",
                        "content": "목록에 있는 id만 choices 배열에 넣으세요.",
                    }
                )
