"""Only disposable DB on port 38463. Uses real local services."""

import os
import asyncio, hashlib, json, time, uuid
from pathlib import Path
import httpx, psycopg, websockets

url = "http://127.0.0.1:18001"
db = f"postgresql://speakup:{os.environ['QA_DB_PASSWORD']}@127.0.0.1:38463/speakup"
fixtures = Path("artifacts/baseline-verification/evidence")


def check(r, code=200):
    assert r.status_code == code, (r.status_code, r.text[:180])
    return r.json()


async def main():
    async with (
        httpx.AsyncClient(base_url=url, timeout=250) as a,
        httpx.AsyncClient(base_url=url, timeout=250) as b,
    ):
        uid = uuid.uuid4().hex
        auth = dict(email=uid + "@example.test", password=uuid.uuid4().hex)
        old = (
            "1234$" + hashlib.sha256(("1234:" + auth["password"]).encode()).hexdigest()
        )
        with psycopg.connect(db) as c:
            c.execute(
                "INSERT INTO users(id,email,display_name,password_hash) VALUES(%s,%s,'legacy',%s)",
                (uid, auth["email"], old),
            )
            c.execute(
                "INSERT INTO sessions(id,user_id,title,scenario,situation,last_report) VALUES(%s,%s,'legacy','presentation','test','{\"saved\":1}')",
                (uid, uid),
            )
        check(await a.get("/api/sessions?user_id=" + uid), 401)
        check(await a.post("/api/auth/login", json=auth | {"password": "wrong"}), 401)
        check(await a.post("/api/auth/login", json=auth))
        with psycopg.connect(db) as c:
            assert (
                c.execute("SELECT password_hash FROM users WHERE id=%s", (uid,))
                .fetchone()[0]
                .startswith("scrypt-v1$")
            )
        assert check(await a.get("/api/sessions"))["sessions"][0]["last_report"] == {
            "saved": 1
        }
        print(
            "PASS legacy login SHA256 -> scrypt; report retained; anonymous, bad password denied"
        )
        bid = check(
            await b.post("/api/auth/signup", json=auth | {"email": "b" + auth["email"]})
        )["user"]["id"]
        session = dict(title="B", scenario="presentation")
        sid = check(await b.post("/api/sessions", json=session))["session"]["id"]
        key = {"session_id": uid, "attempt": "one"}
        for path in [
            "/api/sessions?user_id=" + uid,
            "/api/sessions/" + uid,
            "/api/sessions/" + uid + "/messages",
        ]:
            check(await b.get(path), 403)
        for path, body in [
            ("/api/sessions", session | dict(id=uid, user_id=bid)),
            ("/api/sessions", session | dict(user_id=uid)),
            ("/api/sessions/" + uid + "/messages", dict(role="user", content="test")),
            ("/session/start", key),
            ("/session/end", key),
            ("/api/coach/agent-feedback", key),
        ]:
            check(await b.post(path, json=body), 403)
        check(await b.patch("/api/sessions/" + uid, json=session), 403)
        check(await b.post("/analyze", data=key), 403)
        assert check(await a.get("/api/sessions"))["sessions"][0]["title"] == "legacy"
        print("PASS foreign reads, writes, messages, agent, analyze, start/end denied")
        other = key | dict(session_id=sid)
        for client, data in [(a, key), (b, other), (a, key)]:
            check(await client.post("/session/start", json=data))

        def ws(client, s, channel="hud"):
            return websockets.connect(
                url.replace("http", "ws")
                + "/ws/"
                + channel
                + "?session_id="
                + s
                + "&attempt=one",
                additional_headers={
                    "Cookie": "speakup_session=" + client.cookies["speakup_session"]
                },
            )

        for channel in ["hud", "signals"]:
            try:
                async with ws(b, uid, channel):
                    raise AssertionError
            except websockets.exceptions.InvalidStatus:
                pass
        async with (
            ws(a, uid) as ha,
            ws(b, sid) as hb,
            ws(a, uid, "signals") as sa,
            ws(b, sid, "signals") as sb,
        ):
            for so, rate in [(sa, 250), (sb, 210)]:
                for t in [0.1, 5.2]:
                    if t > 1:
                        await so.send(
                            json.dumps(
                                dict(
                                    kind="prosody",
                                    data=dict(
                                        t_start=0, t_end=4, wpm=rate, filler_count=4
                                    ),
                                )
                            )
                        )
                    await so.send(
                        json.dumps(
                            dict(
                                kind="vision",
                                data=dict(
                                    t=t,
                                    gaze_fixation_ratio=0.1,
                                    posture_sway=0.15,
                                    shoulder_tilt=0.1,
                                    expression_diversity=0.3,
                                    hand_gesture_freq=0.2,
                                ),
                            )
                        )
                    )
            for so, rate in [(ha, 250), (hb, 210)]:
                result = json.loads(await asyncio.wait_for(so.recv(), 6))
                assert (
                    len(result["signals"]) == 4
                    and str(rate) in result["signals"][0]["text"]
                ), result
                print("PASS HUD", rate, [x["kind"] for x in result["signals"]])
                try:
                    await asyncio.wait_for(so.recv(), 0.5)
                    raise AssertionError
                except asyncio.TimeoutError:
                    pass
        for port in [15175, 18001]:
            for lang in ["en", "ko"]:
                r = check(
                    await a.post(
                        f"http://127.0.0.1:{port}/transcribe",
                        data={"language": lang},
                        files={"audio": ("A.wav", (fixtures / "A.wav").read_bytes())},
                    )
                )
                assert r["language"] == lang
                print("PASS form language", port, r["language"], r["word_count"])
        data = key | json.loads((fixtures / "Kko.json").read_text()) | key
        request = dict(
            session_id=sid,
            kind="content",
            payload=dict(segment="발표를 어떻게 시작하면 좋을까요?", manual=True),
        )
        t = time.monotonic()
        end1, end2, answer = await asyncio.gather(
            a.post("/session/end", json=data),
            a.post("/session/end", json=data),
            b.post("/api/coach/agent-feedback", json=request),
        )
        result = check(end1)
        assert (
            result == check(end2)
            and result["ai_status"] == "complete"
            and result["report"]["session_id"] == uid
        ), result.get("reason")
        assert check(answer)["message"]
        print(
            "PASS duplicate end, concurrent direct question",
            round(time.monotonic() - t, 2),
            check(answer),
        )
        check(await a.post("/session/start", json=key), 409)
        async with ws(b, sid) as live:
            check(await b.post("/api/auth/logout"))
            await asyncio.wait_for(live.wait_closed(), 6)
            print(
                "PASS other active session remains accessible after A ends, logout closes B socket"
            )
        token = a.cookies["speakup_session"]
        check(await a.post("/api/auth/logout"))
        check(
            await a.get(
                "/api/sessions", headers={"Cookie": "speakup_session=" + token}
            ),
            401,
        )
        print("PASS closed attempt restart 409, revoked token 401")


asyncio.run(main())
