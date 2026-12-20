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
from itertools import permutations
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

# Projects: a heading with its period and tools, then what was done. The summary on top repeats them.
LONG = """윤다온
백엔드 개발자
두 프로젝트에서 신청과 점검 시스템을 개발했습니다.
주요 프로젝트
동네 지원금 신청 시스템 GitHub ↗
팀 프로젝트 · 판독 엔진 개발 · 2026.03 - 2026.08
Python · FastAPI · SQLite
신청 서류를 읽고 심사 기준과 연결하는 엔진을 개발했습니다.
판독이 불확실하면 심사를 보류하도록 했습니다.
서류 90건을 직접 채점해 시스템 판정과 비교했습니다.
PING · 주소 점검 도구 GitHub ↗
개인 프로젝트 · 설계 및 개발 · 2026
Java · Spring Boot · Docker
주소 11개의 상태를 나눠 점검했습니다.
중복 실행을 만료 시각으로 막았습니다.
주요 수상
장려상 · 지원금 신청
길찾기 앱 GitHub ↗
개인 프로젝트 · 기획 · 2026
Kotlin · Compose · Room
최단 경로를 구하는 화면을 구현했습니다."""
names = lambda text: [(p.name, len(p.facts)) for p in coach.projects(text)]
check("projects", names(LONG), [("동네 지원금 신청 시스템", 3), ("PING · 주소 점검 도구", 2), ("길찾기 앱", 1)])
check("markdown résumé", names("## 프로젝트\n### 동네 나눔 앱 (2025.03 ~ 2025.08)\nReact Native, Firebase\n- 채팅 기능 구현\n- 알림 지연을 5초에서 1초로 단축\n### 시간표 생성기\n- 겹치는 과목을 찾는 알고리즘 설계"),
      [("동네 나눔 앱", 2), ("시간표 생성기", 1)])
check("jobs", names("경력\n한강카페 | 마케터 | 2024.01 - 2025.02\n콘텐츠 48건을 제작했습니다.\n바다서점 | 인턴 | 2023.07 - 2023.12\n독서 모임을 운영했습니다."), [("한강카페", 1), ("바다서점", 1)])
check("an essay heading is not a project", names("지원 동기\n카페에서 대기 시간을 줄였습니다.\n성장 과정\n동아리 예산을 관리했습니다."), [("", 1), ("", 1)])
check("no headings", names(CV), [("", 3)])
single = """### 책방 예약 서비스
Java, Spring Boot, MySQL
- 도서 예약 API를 설계하고 개발했습니다.
- 데이터베이스 잠금으로 중복 예약을 막았습니다."""
check("one structured project keeps every fact", names(single), [("책방 예약 서비스", 2)])
one = coach.projects(single)[0]
check("a project name alone cannot ground a question",
      coach.grounded("책방 예약 서비스에서 해외 지점을 폐쇄하기로 결정한 이유는 무엇인가요?", coach.Ask("decision", one, one.facts[0])), False)
for q, i, valid in [
    ("책방 예약 서비스에서 예약 중복이 발생했을 때 어떻게 대처했나요?", 1, False),
    ("책방 예약 서비스에서 도서 예약 API 응답 속도를 어떻게 검증했나요?", 0, False),
    ("책방 예약 서비스에서 도서 예약 API 응답 속도를 검증한다면 어떤 지표를 보시겠어요?", 0, True),
]:
    check("hypothesis vs claim " + q, coach.grounded(q, coach.Ask("method", one, one.facts[i])), valid)
# The reservation API is real. The places, actions and price change are not.
for q in [
    "책방 예약 서비스에서 도서 예약 API를 일본 지사에 적용한 이유는 무엇이었나요?",
    "책방 예약 서비스에서 도서 예약 API를 전국에 배포한 과정은 어땠나요?",
    "도서 예약 API의 요금을 인상하기로 한 이유는 무엇인가요?",
    "도서 예약 API를 병원에 납품한 경험을 말씀해 주시겠어요?",
    "도서 예약 API에 결제 모듈을 추가한 이유가 무엇인가요?",
    "도서 예약 API를 SQL로 구현하셨나요?",
]:
    check("reject unsupported premise: " + q, coach.grounded(q, coach.Ask("method", one, one.facts[0])), False)
for q, fact in [
    ("도서 예약 API를 전국에 배포한 과정은 어땠나요?", "도서 예약 API를 전국에 배포했습니다."),
    ("도서 예약 API를 구체적으로 어떻게 설계하고 개발했나요?", one.facts[0]),
    ("데이터베이스 잠금을 적용해 중복 예약을 막은 과정에서 어떤 문제를 해결했나요?", one.facts[1]),
    ("목록 조회 응답 시간이 0.3초로 개선된 것을 어떻게 확인했나요?", "목록 조회 응답시간을 0.3초로 줄임"),
]:
    check("allow supported premise: " + q, coach.grounded(q, coach.Ask("method", one, fact)))
campaign = coach.projects("""### 브랜드 캠페인
- 인스타그램 콘텐츠를 제작하고 광고 캠페인을 운영했습니다.
### 고객 리서치
- 설문을 설계하고 고객 인터뷰를 진행했습니다.""")
check("Korean job requirements", [coach.ranked(campaign, "마케터", job)[0].name for job in
      ("인스타그램 광고 운영 경험 우대", "고객 인터뷰와 설문 설계 경험 우대")], ["브랜드 캠페인", "고객 리서치"])
check("a posting term can relate to a different expression in the evidence",
      coach.related(one.facts[1], coach.terms("동시 요청 처리 경험 우대")), ["동시"])
check("no irrelevant expertise", coach.depth("백엔드 개발자", "행사 홍보를 담당했습니다."), "")
check("job-specific depth", all(coach.depth(r, f) for r, f in [
    ("백엔드", "중복 예약 방지"), ("프론트엔드", "렌더링 개선"), ("AI 엔지니어", "분류 모델 개발"),
    ("서비스 기획", "요구사항 조율"), ("마케팅", "광고 캠페인 운영")]))

# Vary both the role and the order of the same projects. These are combinations,
# not independent measurements of real learner résumés.

samples = [
    ("백엔드 개발자", "책방 예약 서비스", "Java, Spring Boot, MySQL", "도서 예약 API를 설계하고 개발했습니다.", "데이터베이스 잠금으로 중복 예약을 막았습니다."),
    ("안드로이드 앱 개발자", "동네 산책 지도", "Kotlin, Jetpack Compose", "GPS로 산책 경로를 기록하는 안드로이드 앱을 개발했습니다.", "오프라인에서도 지도를 볼 수 있도록 구현했습니다."),
    ("마케터", "책방 홍보 행사", "Instagram, Canva", "인스타그램 광고 캠페인을 기획했습니다.", "팔로워가 절반 이상 늘었습니다."),
    ("데이터 분석가", "상권 조사", "Python, SQL, Tableau", "고객 데이터를 전처리하고 시각화했습니다.", "시간대별 매출 지표를 분석했습니다."),
]
for job, title, *_ in samples:
    for count in [1, 2, 4]:
        for group in permutations(samples, count):
            if title not in [row[1] for row in group]:
                continue
            cv = "\n".join(f"### {name}\n{tools}\n- {a}\n- {b}" for _, name, tools, a, b in group)
            top = coach.ranked(coach.projects(cv), job)[0]
            check(f"rank {job} / {count}", (top.name, len(top.facts)), (title, 2))

# An interviewer digs into the two or three projects closest to the job, not into all of them.
found = coach.projects(LONG)
first_for = lambda role, posting="": coach.ranked(found, role, posting)[0].name
check("backend", first_for("백엔드 개발자"), "PING · 주소 점검 도구")
check("app", first_for("안드로이드 앱 개발자"), "길찾기 앱")
check("AI", first_for("AI 엔지니어"), "동네 지원금 신청 시스템")
check("an unknown job follows the learner's order", first_for("우주비행사"), "동네 지원금 신청 시스템")
check("the posting decides", first_for("개발자", "Kotlin, Room 경험"), "길찾기 앱")
check("java is not javascript", coach.relevance("JavaScript", "백엔드 개발자", ""), 0)
many = [coach.Project(str(i), "", [f"{i}번째 프로젝트에서 {k}번째 일을 했습니다." for k in range(4)]) for i in range(5)]
first, second = coach.plan(many, 0), coach.plan(many, 1)
check("three, two and one, project by project", "".join(a.project.name for a in first), "000112")
check("no line and no angle twice", (len({a.fact for a in first}), len({a.angle for a in first})), (6, 6))
check("writing again keeps the main projects and changes the third", "".join(a.project.name for a in second), "000113")
check("writing again takes another line first", first[0].fact != second[0].fact)
check("short projects are filled up from the others", [a.project.name for a in coach.plan([p._replace(facts=p.facts[:1]) for p in many[:2]] + many[2:3], 0)], ["0", "1", "2", "2", "2", "2"])
check("one line, one question", len(coach.plan([coach.Project("", "", ["매장을 운영했습니다."])], 3)), 1)

grounds = "\n".join(facts) + "\n한강배달 백엔드 개발자"
ok = lambda q, seen=(): coach.acceptable(q, grounds, list(seen))
check("grounded question", ok("응답시간을 1.8초에서 0.3초로 줄인 과정을 어떻게 확인했나요?"))
check("altered number", ok("응답시간을 1.8초에서 0:3초로 줄인 과정을 설명해 주시겠어요?"), False)
check("invented number", ok("사용자 100만 명이 동시에 접속하면 어떻게 대응하나요?"), False)
check("invented technology", ok("Redis를 어떤 방식으로 적용해 응답시간을 줄였나요?"), False)
check("private topic", ok("결혼 계획이 업무에 어떤 영향을 줄 것 같나요?"), False)
check("accusation", ok("장애가 났을 때 어떤 문제를 해결하지 못했나요?"), False)
check("no template remnants", ok("인덱스를 추가할 때 …한다면 어떻게 하시겠어요?"), False)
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


wrap = lambda q: json.dumps({"question": q}, ensure_ascii=False)
out, sent, _ = generate(resume="", posting="대규모 트래픽 처리 경험 우대")
for requirement in ["SQL 필수", "백엔드 개발", "광고 운영", "Kotlin 및 Jetpack Compose", "Java, Spring Boot, MySQL, Redis"]:
    single_job, calls, _ = generate(resume="", posting="자격 요건\n- " + requirement)
    check("short posting " + requirement, ([q.source for q in single_job.questions], len(calls)), ([requirement], 0))
check("exclude headers, private topics and benefits",
      coach.requirements("필수 요건\n우대 사항\n기술 스택\n사내 카페 운영\n셔틀 운영\n결혼 필수\n이메일: test@example.com\n근무지: 서울\nSQL 필수\n광고 운영"),
      ["SQL 필수", "광고 운영"])
check("posting alone needs no model", (out.questions[0].basis, len(sent)), ("posting", 0))
good = [
    "중고거래 앱 백엔드에서 본인이 맡은 범위는 어디까지였나요?",
    "목록 조회 응답시간이 줄어든 것을 어떻게 확인했나요?",
    "날씨 알림 봇의 장애 2회는 원인을 어떻게 찾았나요?",
]
out, sent, log = generate(*map(wrap, good), posting="대규모 트래픽 처리 경험")
check("a question per line", [q.question for q in out.questions[:3]], good)
check("sources", ["백엔드" in out.questions[0].source, "인덱스" in out.questions[1].source, "장애" in out.questions[2].source], [True] * 3)
check("no project name is claimed for a résumé without headings", out.focus, [])
check("posting is quoted", (out.questions[3].basis, "‘대규모 트래픽 처리 경험’" in out.questions[3].question), ("posting", True))
check("one call per line is enough", len(sent), 3)
check("model never sees contact details", any(x in json.dumps(sent, ensure_ascii=False) for x in ("010-1234", "gaon@", "1999.03", "가온")), False)
check("log holds counts only", any(x in log for x in ("가온", "백엔드", "인덱스")), False)
# The line copied in front, an invented number and a question about another line are written again or left out.
bad = ["목록 조회 응답시간을 줄였습니다. 이유는 무엇인가요?", "목록 조회를 100만 명이 쓰면 어떻게 되나요?"]
out, sent, _ = generate(wrap(good[0]), *map(wrap, bad), wrap(good[0]), wrap(good[2]))
check("bad wording is retried, then left out", ([q.question for q in out.questions], len(sent)), ([good[0], good[2]], 5))
out, _, _ = generate(wrap("주소 점검 도구에서 중복 실행을 어떻게 막았나요?"), "broken", resume=LONG)
check("only projects with accepted questions appear in the summary", out.focus, ["PING · 주소 점검 도구"])
out, sent, _ = generate("broken")
check("no question is better than an invented one", (type(out), len(sent)), (ValueError, 6))
a, b = (generate(wrap(good[0]), round=n)[1][0]["options"]["seed"] for n in (0, 1))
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
check("equivalent numbers", answer.mismatch("0.30초", "0.3초"), "")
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
check("references the actual action", "조회 쿼리에 인덱스" in out.follow_up)
cache, _, _ = review("저는 Redis 캐시를 적용했습니다. 응답 시간이 0.3초로 줄었습니다.", ["내 행동", "결과"])
check("probe cache consistency only when mentioned", "캐시" in cache.follow_up and "최신" in cache.follow_up)
check("ask about a method", cache.follow_id, "method")
method, _, _ = review("원본이 바뀔 때마다 해당 항목을 삭제하고 다음 조회에서 다시 읽겠습니다.", ["의견·다짐"], focus=cache.follow_id)
check("check the method rather than a reason", (method.items[0].found, method.follow_up), (True, ""))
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
