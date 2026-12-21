"""Run with TEST_DATABASE_URL pointing at a disposable PostgreSQL database."""
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / "services/audio-pipeline/app"), str(ROOT)]
os.environ["DATABASE_URL"] = os.environ["TEST_DATABASE_URL"]
with patch("stt.STT"), patch("fastapi.staticfiles.StaticFiles"):
    from main import app


def signup(client):
    data = {"email": f"{uuid4()}@example.test", "password": str(uuid4())}
    return client.post("/api/auth/signup", json=data).raise_for_status().json()["user"]["id"]


with TestClient(app) as client:
    user = signup(client)
    headers = {"Idempotency-Key": str(uuid4())}
    body = {
        "title": "AI 면접", "scenario": "interview", "focus_goals": ["말 속도"],
        "interview": {"role": "개발자", "questions": [{"question": "자기소개를 해 주세요."}]},
    }

    def start():
        response = client.post("/api/sessions", json=body, headers=headers)
        return response.raise_for_status().json()["session"]

    with ThreadPoolExecutor(max_workers=6) as pool:
        requests = [pool.submit(start) for _ in range(6)]
        sessions = [request.result() for request in requests]
    first = sessions[0]
    assert first["user_id"] == user and first["interview"]["role"] == "개발자"
    assert all(row == first for row in sessions)
    assert client.get("/api/sessions").json()["sessions"] == [first]

    sid = first["id"]
    completed = {**body, "id": sid, "status": "completed", "last_report": {"score": 80}}
    assert client.post("/api/sessions", json=completed, headers=headers).status_code == 400
    client.post("/api/sessions", json=completed).raise_for_status()
    client.delete(f"/api/sessions/{sid}/interview").raise_for_status()
    retry = start()
    assert retry["id"] == sid and retry["interview"] is None
    assert retry["status"] == "completed" and retry["last_report"] == {"score": 80}
    assert client.get("/api/sessions").json()["sessions"] == [retry]

    other = signup(client)
    second = start()
    assert second["user_id"] == other and second["id"] != sid
    assert client.get(f"/api/sessions/{sid}").status_code == 403
    assert client.get("/api/sessions").json()["sessions"] == [second]

print("PASS concurrent starts, retry after completion and erasure, and per-account isolation")
