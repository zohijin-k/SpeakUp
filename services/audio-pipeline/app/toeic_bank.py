"""Original SpeakUp materials. Times are seconds; each schedule is a single source."""

import json
from pathlib import Path

# type, preparation, response, shared preview, question audio plays
FORMAT = [
    ("read", 45, 45, 0, 0),
    ("read", 45, 45, 0, 0),
    ("photo", 45, 30, 0, 0),
    ("photo", 45, 30, 0, 0),
    ("interview", 3, 15, 0, 1),
    ("interview", 3, 15, 0, 1),
    ("interview", 3, 30, 0, 1),
    ("schedule", 3, 15, 45, 1),
    ("schedule", 3, 15, 0, 1),
    ("schedule", 3, 30, 0, 2),
    ("opinion", 45, 60, 0, 1),
]
DIRECTIONS = {
    1: "Read the text on the screen aloud. You have forty-five seconds to prepare and forty-five seconds to read.",
    3: "Describe the picture in detail. You have forty-five seconds to prepare and thirty seconds to speak.",
    5: "Answer three interview questions. After each question, prepare for three seconds. Speak for fifteen seconds each, then thirty seconds for the last question.",
    8: "Study the information for forty-five seconds. Answer three questions after three seconds of preparation each. Speak for fifteen seconds each, then thirty seconds for the final question. You will hear the final question twice.",
    11: "Give your opinion. You have forty-five seconds to prepare and one minute to speak.",
}
READINGS = [
    (
        "도서관 개관",
        "Welcome to the new Riverside Library. Starting this Saturday, visitors can borrow musical instruments as well as books. Please bring your library card and a photo identification document to the service desk. If you would like to try an instrument before taking it home, ask a staff member to reserve a practice room for you.",
    ),
    (
        "항공편 안내",
        "Passengers traveling to Vancouver this afternoon should proceed to the east end of the terminal. Our departure gate has changed because of maintenance work near the main entrance. An airport shuttle will leave from the information desk every ten minutes. Please keep your boarding pass ready and check the monitors for updates.",
    ),
    (
        "동네 장터",
        "Looking for a fresh way to spend your Sunday morning? Visit the farmers market outside City Hall. Local growers will offer seasonal vegetables, fresh fruit, and homemade jam. Bring your own shopping bag to receive a discount at participating stands. Live music begins at noon, just across from the fountain.",
    ),
    (
        "건물 점검",
        "This is a reminder that our building will undergo a safety inspection on Thursday. During the inspection, the elevators in the north wing will be unavailable. Employees who need assistance reaching their offices should contact reception by Wednesday afternoon. We appreciate your patience while we complete this important work.",
    ),
    (
        "박물관 투어",
        "Thank you for joining our evening tour of the science museum. Our first stop will be the space gallery, where you can see a model of a lunar vehicle. Photography is welcome, but please turn off your flash. After the tour, light refreshments will be available on the terrace.",
    ),
    (
        "라디오 교통",
        "Here is your morning traffic report. Heavy rain has slowed traffic on the coastal highway, especially near the tunnel. Drivers heading downtown should consider taking the bridge instead. The rain is expected to clear by lunchtime, and we will bring you another update immediately after the news.",
    ),
    (
        "식당 예약",
        "You have reached the reservation line for the Garden Restaurant. We are closed on Mondays, but you can leave a message at any time. Please include your name, your telephone number, and the number of guests in your party. A member of our team will return your call on the next business day.",
    ),
    (
        "지역 봉사",
        "Our annual neighborhood cleanup takes place next weekend. Volunteers will meet at the entrance to Maple Park and work in small groups along the river. Gloves and drinking water will be provided. Please wear comfortable shoes and arrive early enough to collect your supplies before the opening announcements.",
    ),
    (
        "수영장 이용",
        "Attention, members of the community sports center. Swimming lessons for adults will begin next month. Whether you are learning to swim or preparing for a competition, our instructors can help you reach your goals. Registration opens on Friday, and space in each class is limited to eight participants.",
    ),
    (
        "시상식",
        "Before we announce the winners of this year's design competition, we would like to thank everyone who submitted a project. The judges were especially impressed by the creative use of recycled materials. All of the final entries will be on display in the lobby throughout the week, so please take a moment to explore them.",
    ),
]
# Each cue is an observable language signal, not a claim about personal truth.
INTERVIEWS = [
    (
        "출퇴근",
        "A city planner is interviewing you about transportation.",
        (
            "How do you usually get to work or school, and how long does it take?",
            "bus|train|subway|walk|drive|bike|car|foot|taxi|cycle|scooter",
            "교통수단",
            "소요 시간",
        ),
        (
            "When did you last take a bus, and where did you go?",
            "bus|took|rode|went|never",
            "최근 시점",
            "목적지",
        ),
        (
            "Would you prefer cheaper fares or more frequent trains? Explain your choice.",
            "fare|fares|cheaper|frequent|frequency|train|trains|price|often|cost",
        ),
    ),
    (
        "요리",
        "A magazine is surveying readers about cooking at home.",
        (
            "How often do you cook, and what do you usually make?",
            "cook|make|prepare|eat|bake|food",
            "빈도",
            "만드는 음식",
        ),
        (
            "Who taught you to cook, and when did you start?",
            "cook|learned|taught|started",
            "배운 대상",
            "최근 시점",
        ),
        (
            "Do you prefer following a recipe or creating your own dish? Why?",
            "recipe|recipes|dish|dishes|create|own|cook|cooking",
        ),
    ),
    (
        "온라인 회의",
        "A software company wants to learn about your online meetings.",
        (
            "How often do you attend online meetings, and which device do you use?",
            "meetings|meeting|call|use",
            "빈도",
            "장치",
        ),
        (
            "How long was your last video call, and who was it with?",
            "video|call|spoke|talked|meeting",
            "소요 시간",
            "상대",
        ),
        (
            "Would you rather keep your camera on or off in a group meeting? Give a reason.",
            "camera|on|off|meeting|privacy|video",
        ),
    ),
    (
        "독서",
        "A bookstore is conducting a short survey about reading habits.",
        (
            "What kind of books do you enjoy, and how often do you read them?",
            "read|reading|books|book",
            "장르",
            "빈도",
        ),
        (
            "Where do you usually read, and what time of day do you read there?",
            "read|reading|books",
            "장소",
            "시간대",
        ),
        (
            "Would you choose a printed book or an electronic book for a long trip? Explain why.",
            "print|printed|paper|electronic|digital|ebook|kindle|books|book",
        ),
    ),
    (
        "운동",
        "A fitness club is asking about exercise in your area.",
        (
            "What type of exercise do you do, and how often do you do it?",
            "exercise|workout|play|go|run|walk",
            "운동",
            "빈도",
        ),
        (
            "Where did you last exercise, and how much time did you spend there?",
            "exercise|worked|played|ran|walked|swam|spent",
            "장소",
            "소요 시간",
        ),
        (
            "Do you prefer exercising alone or with a group? Please explain.",
            "exercise|exercising|alone|group|friends|together|myself|others",
        ),
    ),
]
# title, date, venue, agenda, false premise for the second question
SCHEDULES = [
    (
        "Green Business Forum",
        "May 12",
        "Harbor Hall",
        [
            ("9:00 AM", "Welcome Talk"),
            ("10:00 AM", "Solar Power"),
            ("1:00 PM", "Clean Transport"),
            ("3:00 PM", "Energy Storage"),
        ],
        "11:00 AM",
    ),
    (
        "Travel Photography Day",
        "June 18",
        "Lake Studio",
        [
            ("8:00 AM", "Camera Setup"),
            ("11:00 AM", "Portrait Lighting"),
            ("2:00 PM", "Street Photography"),
            ("4:00 PM", "Photo Editing"),
        ],
        "9:00 AM",
    ),
    (
        "Hotel Guest Activities",
        "July 21",
        "Pine Hotel",
        [
            ("7:00 AM", "Morning Yoga"),
            ("9:00 AM", "Garden Tour"),
            ("1:00 PM", "Boat Ride"),
            ("5:00 PM", "Cooking Class"),
        ],
        "10:00 AM",
    ),
    (
        "New Staff Orientation",
        "August 14",
        "Cedar Center",
        [
            ("9:00 AM", "Team Breakfast"),
            ("11:00 AM", "Safety Training"),
            ("1:00 PM", "Office Tour"),
            ("2:00 PM", "Benefits Review"),
        ],
        "8:00 AM",
    ),
    (
        "Community Arts Festival",
        "October 16",
        "Hill Park",
        [
            ("8:00 AM", "Art Market"),
            ("10:00 AM", "Clay Workshop"),
            ("2:00 PM", "Dance Show"),
            ("5:00 PM", "Jazz Concert"),
        ],
        "11:00 AM",
    ),
]
OPINIONS = [
    (
        "공원 예산",
        "Should cities spend more money on public parks than on parking facilities? Support your opinion with reasons and an example.",
        "city|cities|money|parks|park|parking|spaces|green",
    ),
    (
        "직원 교육",
        "Is it better to learn a new job by watching a colleague or by taking a class? Give reasons and an example.",
        "learn|job|class|classes|colleague|coworker|training|watching|course",
    ),
    (
        "스마트폰",
        "Do you agree that students should put away their phones during lunch breaks? Give reasons and an example.",
        "phone|phones|smartphones|student|students|lunch|break",
    ),
    (
        "쇼핑 선택",
        "When buying furniture, is durability more important than appearance? Explain your view with reasons and an example.",
        "furniture|durability|durable|appearance|last|longer|design|quality|looks",
    ),
    (
        "근무 일정",
        "Should employers allow workers to choose when to start their workday? Give reasons and a specific example.",
        "employers|employees|workers|time|hours|schedule|flexible|start|work",
    ),
]
PHOTOS = [
    "꽃집",
    "공원 체스",
    "자전거 수리",
    "업무 회의",
    "물류 창고",
    "호수 카누",
    "제빵",
    "해변 산책",
    "거리 청소",
    "녹음실",
]


def build():
    for s in range(5):
        title, date, venue, rows, wrong = SCHEDULES[s]
        sheet = {"title": title, "date": date, "venue": venue, "rows": rows}
        topic, intro, *interview = INTERVIEWS[s]
        for n, (kind, prepare, seconds, preview, plays) in enumerate(FORMAT, 1):
            key = f"s{s + 1}q{n}"
            q = {
                "id": key,
                "set": s + 1,
                "number": n,
                "kind": kind,
                "prepare": prepare,
                "seconds": seconds,
                "preview": preview,
                "plays": plays,
                "level": (
                    "기초"
                    if n in [1, 3, 5, 8]
                    else "도전"
                    if n in [7, 10, 11]
                    else "표준"
                ),
                "license": "SpeakUp original · MIT",
                "audio": f"{key}.mp3" if plays else None,
            }
            if n in DIRECTIONS:
                q.update(direction=f"part-{n}.mp3")
            if kind == "read":
                q["topic"], q["prompt"] = READINGS[2 * s + n - 1]
            elif kind == "photo":
                i = 2 * s + n - 3
                q.update(
                    topic=PHOTOS[i],
                    image=f"photo-{i}.jpg",
                    prompt="Describe the picture in detail.",
                )
            elif kind == "interview":
                q.update(topic=topic, prompt=interview[n - 5][0], context=intro)
                if n == 5:
                    q.update(intro=f"survey-{s + 1}.mp3")
            elif kind == "schedule":
                if n == 8:
                    q.update(
                        intro=f"call-{s + 1}.mp3",
                        context=f"Hello, I am calling about {title}. Can you help me plan my visit?",
                    )
                q.update(
                    topic=title,
                    sheet=sheet,
                    prompt=[
                        f"On what date and at which venue will {title} take place?",
                        f"I heard that {rows[1][1]} starts at {wrong.replace(':00', '')}. Is that correct? Please confirm the start time.",
                        [
                            "Which two business sessions can I attend after lunch, and what time does each one start?",
                            "I can only attend in the afternoon. What are the photography topics and their starting times?",
                            "I want to reserve both afternoon activities at the hotel. What are they, and when do they begin?",
                            "I will miss the morning orientation. Could you list the afternoon events with their start times?",
                            "What performances are scheduled for the afternoon, and when does each performance start?",
                        ][s],
                    ][n - 8],
                )
            else:
                q["topic"], q["prompt"], _ = OPINIONS[s]
            yield q


BANK = {q["id"]: q for q in build()}


def narration():
    for n, t in DIRECTIONS.items():
        yield f"part-{n}.mp3", t
    for q in BANK.values():
        if q.get("intro"):
            yield q["intro"], q["context"]
        if q["audio"]:
            yield q["audio"], q["prompt"]


if __name__ == "__main__":
    Path("artifacts/phase4/bank.json").write_text(
        json.dumps(list(BANK.values()), ensure_ascii=False, indent=2) + "\n"
    )
