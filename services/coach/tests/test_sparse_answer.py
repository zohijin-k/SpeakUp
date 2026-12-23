"""An answer with almost nothing in it gets something to say next, not a speed reading. No model is called."""

import asyncio
import json
import unittest
from unittest.mock import patch

import httpx

from packages.schema import SessionBundle, SttSegment
from packages.schema.event import SessionAggregates
from packages.schema.report import AxisAccuracy
from packages.schema.grounding import catalog, verify
from services.coach.app import evaluation


def bundle(text, duration, scenario="presentation", gaze=False):
    axes = [AxisAccuracy(axis="delivery", available=True, score=50)]
    if gaze:
        axes.append(AxisAccuracy(axis="gaze", available=True, score=50))
    count = len(text.split())
    return SessionBundle(
        session_id="s", scenario=scenario, duration_s=duration, full_transcript=text, words=[], events=[],
        aggregates=SessionAggregates(avg_wpm=count / duration * 60, filler_per_minute=0, gaze_central_fraction=0.7,
                                     posture_sway_mean=0, expression_diversity_mean=0),
        accuracy_per_axis=axes, tracked_seconds=duration if gaze else 0,
        stt_segments=[SttSegment(t_start=0, t_end=duration, text=text, words=[], is_final=True)],
    )


def topics(value):
    return {key.split(".")[0] for key in catalog(value).choices}


class SparseAnswer(unittest.TestCase):
    hello = "안녕 안녕하세요 반가워요. 오늘 안녕하세요 네 반갑습니다."

    def test_greetings_only(self):
        value = bundle(self.hello, 14.3)
        with patch.object(httpx.AsyncClient, "post", side_effect=AssertionError("no model needed")):
            report = asyncio.run(evaluation.evaluate(value))
        self.assertIn("인사말이 대부분", report.overall_summary)
        self.assertNotIn("분당", report.overall_summary)
        self.assertIn("무슨 일이 있었는지", report.top_priorities[0].suggestion)
        self.assertTrue(any("속도와 필러는 평가하지 않았습니다" in x for x in report.limitations))
        # The aggregator rebuilds the same advice from its own copy of the session.
        self.assertEqual(verify(value, report.model_dump(mode="json")).recommendations, report.recommendations)

    def test_little_said_in_a_long_time(self):
        value = bundle("오늘 학교에 가서 수업을 듣고 도서관에서 과제를 했습니다", 30)
        self.assertEqual(topics(value), {"content"})
        self.assertNotIn("인사말", next(iter(catalog(value).choices.values())).interpretation)

    def test_interview_advice(self):
        advice = next(iter(catalog(bundle(self.hello, 14.3, "interview")).choices.values())).suggestion
        self.assertIn("질문에 대한 답", advice)

    def test_content_leads_other_evidence(self):
        value = bundle(self.hello, 14.3, gaze=True)

        async def send(*args, **kwargs):
            return httpx.Response(200, request=httpx.Request("POST", "http://x"),
                                  json={"message": {"content": json.dumps({"choices": ["gaze.compare"]})}})

        with patch.object(evaluation.llm, "PROVIDER", "ollama"), patch.object(httpx.AsyncClient, "post", side_effect=send):
            report = asyncio.run(evaluation.evaluate(value))
        self.assertEqual([r.id for r in report.recommendations], ["content.continue", "gaze.compare"])

    def test_speed_is_still_read_when_enough_was_said(self):
        words = "오늘은 학교에서 발표를 준비하면서 팀원들과 자료를 나누고 순서를 정했습니다 "
        self.assertEqual(topics(bundle(words * 3, 30)), {"pace_slow"})
        # Short, but spoken at a normal pace.
        self.assertEqual(topics(bundle(words * 2, 9)), {"pace_range"})


if __name__ == "__main__":
    unittest.main()
