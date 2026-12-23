"""Free talk and presentation content. The model's labels are faked: code decides what counts as found."""

import asyncio
import contextlib
import io
import json
import unittest
from unittest.mock import patch

import httpx
from pydantic import ValidationError

from services.coach.app import story


def review(kind, text, labels=None):
    """labels: what the model says of each sentence, or one label for all of them."""
    sent = []

    async def post(self, url, json=None):
        sent.append(json)
        keys = json["format"]["required"]
        done = sum(len(x["format"]["required"]) for x in sent[:-1])
        tags = [labels] * len(keys) if isinstance(labels, str) else labels[done:done + len(keys)]
        content = dumps(dict(zip(keys, tags)))
        return httpx.Response(200, json={"message": {"content": content}}, request=httpx.Request("POST", url))

    log = io.StringIO()
    with patch.object(httpx.AsyncClient, "post", post), contextlib.redirect_stdout(log):
        out = asyncio.run(story.review(story.StoryRequest(kind=kind, text=text)))
    return out, sent, log.getvalue()


dumps = lambda x: json.dumps(x, ensure_ascii=False)
found = lambda out: {i.id: i.quote for i in out.items if i.found}


class Story(unittest.TestCase):
    def test_casual_speech_without_full_stops(self):
        self.assertEqual(
            story.sentences("네 어제 학교에 갔어 비가 와서 다 젖었거든 근데 재밌었어요 배가 고프니까 밥을 먹었다"),
            ["네 어제 학교에 갔어", "비가 와서 다 젖었거든", "근데 재밌었어요", "배가 고프니까 밥을 먹었다"],
        )
        self.assertEqual(story.sentences("촛불을 켰어요, 많이 웃었다, 끝"), ["촛불을 켰어요,", "많이 웃었다,", "끝"])
        self.assertEqual(len(story.sentences("오늘 밥을 먹었습니다. " * 40)), 40)

    def test_free_talk_shows_own_sentences(self):
        text = "어제 한강에 갔어요. 버스를 잘못 타서 늦었어요. 친구에게 정말 고마웠어요."
        out, _, log = review("free", text, ["있었던 일", "있었던 일", "느낌·생각"])
        self.assertEqual(found(out), {"event": "어제 한강에 갔어요.", "reason": "버스를 잘못 타서 늦었어요.", "feeling": "친구에게 정말 고마웠어요."})
        self.assertTrue(all(quote in text for quote in found(out).values()))
        self.assertEqual((out.follow_id, bool(out.follow_up), "한강" in log), ("", True, False))

    def test_missing_part_becomes_a_tip_and_the_next_question(self):
        out, _, _ = review("free", "오늘 수업을 세 개 들었어 저녁에는 도서관에서 과제를 했어", "있었던 일")
        self.assertEqual(list(found(out)), ["event"])
        self.assertTrue(all(i.tip for i in out.items if not i.found))
        self.assertEqual(out.follow_id, "reason")

    def test_greetings_need_no_model(self):
        for kind in ("free", "presentation"):
            out, sent, _ = review(kind, "안녕하세요 안녕하세요 반갑습니다. 저는 김하늘입니다. 여러분 안녕하세요. 감사합니다.")
            self.assertEqual((found(out), sent), ({}, []))
        out, _, _ = review("free", "안녕하세요 반가워요 오늘 있었던 일을 말해 볼게요 네 안녕하세요", "있었던 일")
        self.assertEqual(found(out), {})
        self.assertEqual(review("free", "안녕 반가워요")[0].status, "short")

    def test_model_labels_alone_prove_nothing(self):
        text = "저는 매일 커피를 마십니다. 회사 앞에 카페가 있습니다. 빨리 방학이 왔으면 좋겠어요."
        self.assertNotIn("event", found(review("free", text, "있었던 일")[0]))
        text = "화면은 넓습니다. 왼쪽에 메뉴가 있습니다. 오른쪽에 결과가 나옵니다."
        self.assertEqual(found(review("presentation", text, "사례·수치")[0]), {})
        self.assertEqual(found(review("presentation", text, "정리·제안")[0]), {})

    def test_presentation(self):
        text = ("안녕하세요 저는 이도현입니다. 도로가 좁습니다. 오늘은 자전거 도로를 말씀드리겠습니다. 작년에 사고가 이백 건 있었습니다. "
                "정리하면 도로를 나눠야 안전합니다. 질문 있으시면 말씀해 주세요. 감사합니다.")
        out, _, _ = review("presentation", text, ["인사·군말", "주제·주장", "주제·주장", "주제·주장", "사례·수치", "정리·제안", "정리·제안", "인사·군말"])
        self.assertEqual(found(out), {
            "point": "오늘은 자전거 도로를 말씀드리겠습니다.", "support": "작년에 사고가 이백 건 있었습니다.",
            "close": "정리하면 도로를 나눠야 안전합니다."})

    def test_summary_counts_only_near_the_end(self):
        text = "정리하면 물을 마셔야 합니다. " + "컵에는 물이 담깁니다. " * 8
        self.assertNotIn("close", found(review("presentation", text, "설명")[0]))

    def test_spacing_of_recognised_speech(self):
        text = "독서 모임을 소개합니다. 매주 책 한 권을 읽습니다. 게시판에 이름을 적어주세요."
        self.assertEqual(found(review("presentation", text, "설명")[0]), {"point": "독서 모임을 소개합니다.", "close": "게시판에 이름을 적어주세요."})

    def test_long_talk_is_labelled_in_parts(self):
        out, sent, _ = review("free", "학교에 갔습니다. " * 39 + "정말 즐거웠습니다.", "있었던 일")
        self.assertEqual([len(x["format"]["required"]) for x in sent], [16, 16, 8])
        self.assertEqual(found(out)["feeling"], "정말 즐거웠습니다.")

    def test_limits(self):
        for bad in ({"kind": "interview", "text": "가"}, {"kind": "free", "text": ""}, {"kind": "free", "text": "가" * 6001}):
            self.assertRaises(ValidationError, story.StoryRequest, **bad)


if __name__ == "__main__":
    unittest.main()
