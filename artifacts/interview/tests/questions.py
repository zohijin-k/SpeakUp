"""Interview questions, answer evidence, résumé reading and storage rules. Made-up people only.
No device, network, database or model.

  .venv/bin/python artifacts/interview/tests/questions.py
"""

import asyncio
import contextlib
import importlib.util
import io
import json
import sys
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))
from services.coach.app import answer, interview as coach  # noqa: E402

spec = importlib.util.spec_from_file_location("gateway_interview", ROOT / "services/audio-pipeline/app/interview.py")
gateway = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gateway)
failed = []


def check(name, actual, expected=True):
    if actual != expected:
        failed.append(name)
        print(f"FAIL {name}\n  expected {expected!r}\n  actual   {actual!r}")


CV = """지원자 김가온 / 010-1234-5678 / gaon@example.test
생년월일: 1999.03.02
주소: 어느시 어느구 어느길 1
포트폴리오 https://example.test/gaon
중고거래 앱 백엔드 담당, 4인 팀. Spring Boot, MySQL.
목록 조회 응답시간을 인덱스 추가로 1.8초에서 0.3초로 줄임
날씨 알림 봇 3개월 운영, 장애 2회 발생 후 재시도 로직 추가"""

# Contact and private details never become a source line.
facts = coach.lines(CV)
check("private lines", any(x in " ".join(facts) for x in ("010", "@", "1999", "어느길", "http")), False)
check("work lines stay", len([f for f in facts if "백엔드" in f or "인덱스" in f or "장애" in f]), 3)
check("a date range is not a phone number", coach.lines("배달 앱 운영 2024.03-2025.08 담당"), ["배달 앱 운영 2024.03-2025.08 담당"])
check("resident number", "990302" in " ".join(coach.lines("주민번호 990302-1234567 카페 매장 운영 담당")), False)

# A long résumé keeps the lines about work, in order, and says that it was shortened.
long = [f"취미와 관심사에 대한 이야기 {'가나다라마바사'[i % 7]}{i % 7}" for i in range(7)] + ["배송 추적 화면을 개발해 문의를 30% 줄임"]
kept, trimmed = coach.fit(long, 60)
check("shortened", (trimmed, long[-1] in kept), (True, True))

grounds = "\n".join(facts) + "\n한강배달 백엔드 개발자"
ok = lambda q, seen=(): coach.acceptable(q, grounds, list(seen))
check("grounded question", ok("응답시간을 1.8초에서 0.3초로 줄인 과정을 어떻게 확인했나요?"))
check("altered number", ok("응답시간을 1.8초에서 0:3초로 줄인 과정을 설명해 주시겠어요?"), False)
check("invented number", ok("사용자 100만 명이 동시에 접속하면 어떻게 대응하나요?"), False)
check("invented technology", ok("Redis를 어떤 방식으로 적용해 응답시간을 줄였나요?"), False)
check("private topic", ok("결혼 계획이 업무에 어떤 영향을 줄 것 같나요?"), False)
check("accusation", ok("장애가 났을 때 어떤 문제를 해결하지 못했나요?"), False)
check("two questions in one", ok("장애가 발생한 원인은 무엇이며, 해결한 방법은 무엇인가요?"), False)
check("repeated", ok("장애 2회 발생 후 재시도 로직을 왜 추가했나요?", ["장애 2회 발생 후 재시도 로직을 추가했나요?"]), False)
check("polite ending", coach.polite("무엇을 했는가?"), "무엇을 했나요?")
check("polite ending of a noun", coach.polite("이유는 무엇인가?"), "이유는 무엇인가요?")
check("posting", coach.requirements("자격 요건\n대규모 트래픽 처리 경험\n급여: 회사 내규, 협업 수당\nJava 서버 개발 가능자\n데이터 분석 경험 우대"),
      ["대규모 트래픽 처리 경험", "Java 서버 개발 가능자"])


class Answer:
    def __init__(self, body):
        self.body = body

    def raise_for_status(self):
        pass

    def json(self):
        return {"message": {"content": self.body}}


def generate(*replies, **fields):
    sent = []

    async def post(self, url, json):
        sent.append(json)
        return Answer(replies[min(len(sent), len(replies)) - 1])

    request = coach.InterviewRequest(**{"company": "한강배달", "role": "백엔드 개발자", "resume": CV, **fields})
    log = io.StringIO()
    with patch("httpx.AsyncClient.post", post), contextlib.redirect_stdout(log):
        try:
            out = asyncio.run(coach.generate(request))
        except ValueError as error:
            out = error
    return out, sent, log.getvalue()


good = {
    "role": "중고거래 앱에서 백엔드 담당으로 어떤 범위를 맡았나요?",
    "method": "인덱스 추가로 응답시간을 줄인 과정을 어떻게 진행했나요?",
    "decision": "Redis 100대를 쓰기로 한 이유는 무엇인가요?",
    "problem": "날씨 알림 봇에서 장애 2회의 원인을 어떻게 파악했나요?",
    "result": "",
    "learned": "",
}
body = json.dumps({k: {"fact": 1, "question": v} for k, v in good.items()}, ensure_ascii=False)
out, sent, log = generate(body, posting="대규모 트래픽 처리 경험")
check("only grounded questions", [q.question for q in out.questions][:3], [good["role"], good["method"], good["problem"]])
# The model said line 1 for all three. The source must be the line each question is about.
check("sources", ["백엔드" in out.questions[0].source, "인덱스" in out.questions[1].source, "장애" in out.questions[2].source], [True] * 3)
check("posting is quoted", (out.questions[3].basis, "‘대규모 트래픽 처리 경험’" in out.questions[3].question), ("posting", True))
check("one call is enough", len(sent), 1)
check("model never sees contact details", any(x in json.dumps(sent, ensure_ascii=False) for x in ("010-1234", "gaon@", "1999.03")), False)
check("log holds counts only", any(x in log for x in ("가온", "백엔드", "인덱스")), False)
out, sent, _ = generate("broken", body)
check("retry after a broken answer", (len(sent), len(out.questions)), (2, 3))
out, sent, _ = generate("broken")
check("no question is better than an invented one", (type(out), len(sent)), (ValueError, 2))
a, b = generate(body)[1][0]["options"]["seed"], generate(body, round=1)[1][0]["options"]["seed"]
check("writing again asks differently", a != b)

# Answers: the model only labels sentences. Code decides what is evidence, and it never praises
# something the learner did not say.
check("sentences without full stops", answer.sentences("네. 저는 서버를 맡았습니다 응답이 빨라졌어요 끝입니다"),
      ["네. 저는 서버를 맡았습니다", "응답이 빨라졌어요", "끝입니다"])
check("question kinds", [answer.kind(*x) for x in (("1분 동안 자기소개를 해 주세요.", "resume"), ("인덱스를 왜 추가했나요?", "resume"),
      ("의견이 달랐던 경험을 말씀해 주세요.", "common"), ("본인의 강점은 무엇인가요?", "common"))], ["opinion", "experience", "experience", "opinion"])
check("past tense", [answer.past_tense(x) for x in ("방식을 바꿨습니다", "문의가 줄었어요", "할 수 있습니다", "하겠습니다", "본 적이 있습니다")], [True, True, False, False, True])


def found(row, label, what, role="백엔드 개발자"):
    return bool(answer.evidence([row], [label], what, role))


check("own action", found("저는 조회 쿼리에 인덱스를 추가했습니다.", "내 행동", "action"))
check("team action is not the learner's", found("저희 팀이 서버를 고쳤습니다.", "결과", "action"), False)
check("vague action", found("저는 정말 열심히 노력했습니다.", "내 행동", "action"), False)
check("plan is not an action", found("저는 인덱스를 추가하겠습니다.", "내 행동", "action"), False)
check("result", found("응답시간이 절반으로 줄었습니다.", "결과", "result"))
check("the starting situation is not a result", found("신입 회원이 크게 줄었습니다.", "상황", "result"), False)
check("off-topic sentence", found("저는 어제 영화표를 세 장 샀습니다.", "다른 이야기", "action"), False)
check("link to the job", found("백엔드 업무에서도 느린 조회를 먼저 찾겠습니다.", "의견·다짐", "link"))
check("reason", (found("쓰기보다 읽기가 많았기 때문입니다.", "상황", "reason"), found("저는 인덱스를 추가했습니다.", "내 행동", "reason")), (True, False))
check("different number", "0.5초" in answer.mismatch("0.5초로 줄였습니다", "1.8초 걸리던 조회를 개선"), True)
check("same or unclear numbers", [answer.mismatch(*x) for x in (("0.3초로 줄였습니다", "0.3초"), ("0.5초로 줄였습니다", "1.8초에서 0.3초로"), ("3명이 했습니다", "4개월"))], [""] * 3)


def review(text, labels=(), near=1.0, **fields):
    sent = []

    async def post(self, url, json):
        sent.append(json)
        if url.endswith("/embed"):
            if near is None:
                raise coach.httpx.ConnectError("no embedding model")
            return type("R", (Answer,), {"json": lambda s: {"embeddings": [[1, 0]] + [[near, (1 - near**2) ** 0.5]] * (len(json["input"]) - 1)}})("")
        return Answer(dumps({str(i): x for i, x in enumerate(labels, 1)}))

    log = io.StringIO()
    with patch("httpx.AsyncClient.post", post), contextlib.redirect_stdout(log):
        out = asyncio.run(answer.review(answer.ReviewRequest(**{"question": "인덱스를 추가한 과정을 설명해 주세요.", "role": "백엔드 개발자", "basis": "resume", "answer": text, **fields})))
    return out, sent, log.getvalue()


dumps = lambda x: json.dumps(x, ensure_ascii=False)
said = "조회가 많이 느렸습니다. 저는 조회 쿼리에 인덱스를 추가했습니다."
out, sent, log = review(said, ["상황", "내 행동"])
check("quote and follow-up", ([(i.id, i.found, i.quote) for i in out.items], out.follow_id),
      ([("action", True, "저는 조회 쿼리에 인덱스를 추가했습니다."), ("result", False, "")], "result"))
check("the answer is not logged", "인덱스" in log, False)
check("works without the embedding model", review(said, ["상황", "내 행동"], near=None)[0].status, "checked")
out, sent, _ = review(said, ["상황", "내 행동"], near=0.2)
check("unrelated answer gets no items", (out.status, out.items, out.follow_up, len(sent)), ("unrelated", [], "", 1))
out, sent, _ = review("네, 했습니다.")
check("short answer asks no model", (out.status, sent), ("short", []))
out, _, _ = review(said, ["상황", "내 행동"], focus="result")
check("a follow-up is checked for what it asked, once", ([i.id for i in out.items], out.follow_up), (["result"], ""))

# Storage: only the known fields, within limits.
kept = gateway.stored({"company": " 가 ", "role": "나", "resume": "원문", "questions": [
    {"question": "질문", "source": "근거", "basis": "resume", "extra": 1}, {"question": " "}, "x", {"question": "q", "basis": "?"}]})
check("stored", kept, {"company": "가", "role": "나", "questions": [
    {"question": "질문", "source": "근거", "basis": "resume"}, {"question": "q", "source": "", "basis": "common"}]})
check("nothing stored", gateway.stored(None), None)
for bad in ([], {}, {"questions": []}, {"questions": "x"}):
    try:
        gateway.stored(bad)
        check(f"rejects {bad}", False)
    except ValueError:
        pass


# PDF: rows cut at the margin are joined; broken, empty and foreign files give advice.
def pdf(text=""):
    stream = f"BT /F1 12 Tf 40 700 Td ({text}) Tj ET".encode()
    objects = [b"<</Type/Catalog/Pages 2 0 R>>", b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
               b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
               b"<</Length %d>>stream\n%s\nendstream" % (len(stream), stream), b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"]
    data, offsets = b"%PDF-1.4\n", []
    for i, item in enumerate(objects, 1):
        offsets.append(len(data))
        data += b"%d 0 obj%s endobj\n" % (i, item)
    start = len(data)
    data += b"xref\n0 6\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % o for o in offsets)
    return data + b"trailer<</Size 6/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF" % start


line = "Built a campus market server with Spring Boot and MySQL"
check("pdf text", gateway.read_resume(pdf(line))["text"], line)
for name, data, words in (("image only", pdf(), "스캔"), ("broken", b"%PDF-1.4 broken", "읽지 못했어요"),
                          ("word file", b"PK\x03\x04", "PDF 파일만"), ("too large", b"%PDF-" + b"0" * gateway.MAX_BYTES, "10MB")):
    try:
        gateway.read_resume(data)
        check(name, "read", "refused")
    except gateway.UnreadableResume as error:
        check(name, words in str(error))
row = "카페 브랜드 인턴 6개월 동안 인스타그램 콘텐츠 48건을 제작하고 팔로워 2,100명에"
check("cut word", gateway.unwrap(row + "\n서 시작했습니다"), row + "서 시작했습니다")
check("next item", gateway.unwrap(row + "\n• 신메뉴 기획").count("\n"), 1)

print("FAILED" if failed else "interview questions passed")
sys.exit(bool(failed))
