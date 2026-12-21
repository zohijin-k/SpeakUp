"""Small PostgreSQL persistence layer for the SpeakUp prototype.

The app is still a local competition prototype, so this keeps the API compact:
users, sessions, agent messages, and latest report snapshots.
"""

from __future__ import annotations

import hashlib
import os
import secrets
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

DATABASE_URL = os.environ.get("DATABASE_URL")


class DatabaseUnavailable(RuntimeError):
    pass


def _require_database_url() -> str:
    if not DATABASE_URL:
        raise DatabaseUnavailable("DATABASE_URL is not configured")
    return DATABASE_URL


@contextmanager
def get_conn() -> Iterator[psycopg.Connection]:
    # A paused or sleeping database accepts the connection and never answers. Fail instead of waiting.
    conn = psycopg.connect(_require_database_url(), row_factory=dict_row, connect_timeout=5)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:18]}"


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.scrypt(
        password.encode(), salt=bytes.fromhex(salt), n=2**17, r=8, p=1, maxmem=256 * 1024 * 1024
    )
    return f"scrypt-v1${salt}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        if stored.startswith("scrypt-v1$"):
            _, salt, expected = stored.split("$")
            digest = hashlib.scrypt(
                password.encode(), salt=bytes.fromhex(salt), n=2**17, r=8, p=1, maxmem=256 * 1024 * 1024
            ).hex()
        else:
            salt, expected = stored.split("$")
            digest = hashlib.sha256(f"{salt}:{password}".encode()).hexdigest()
        return secrets.compare_digest(digest, expected)
    except ValueError:
        return False


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def rotate_token(old, user_id=None):
    with get_conn() as conn:
        conn.execute("DELETE FROM logins WHERE token_hash=%s OR expires_at <= now()", (token_hash(old),))
        if user_id:
            token = secrets.token_urlsafe(32)
            conn.execute(
                "INSERT INTO logins(token_hash,user_id) VALUES (%s,%s)", (token_hash(token), user_id)
            )
            return token


def identity(token):
    if not token:
        return None
    with get_conn() as conn:
        row = conn.execute(
            """SELECT u.* FROM users u JOIN logins l ON l.user_id=u.id
                              WHERE token_hash=%s AND expires_at>now()""",
            (token_hash(token),),
        ).fetchone()
    return user_public(row) if row else None


def owned(user_id, sid):
    with get_conn() as conn:
        return (
            conn.execute("SELECT 1 FROM sessions WHERE id=%s AND user_id=%s", (sid, user_id)).fetchone()
            is not None
        )


def init_db() -> None:
    if not DATABASE_URL:
        return
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
              id TEXT PRIMARY KEY,
              email TEXT UNIQUE NOT NULL,
              display_name TEXT NOT NULL,
              password_hash TEXT NOT NULL,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sessions (
              id TEXT PRIMARY KEY,
              user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              title TEXT NOT NULL,
              scenario TEXT NOT NULL,
              situation TEXT NOT NULL,
              focus_goals JSONB NOT NULL DEFAULT '[]'::jsonb,
              source TEXT NOT NULL DEFAULT 'live',
              status TEXT NOT NULL DEFAULT 'ready',
              last_report JSONB,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
              updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
            """
        )
        # Company, role and chosen questions of an interview session. Older sessions have none.
        conn.execute("ALTER TABLE sessions ADD COLUMN IF NOT EXISTS interview JSONB")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS agent_messages (
              id TEXT PRIMARY KEY,
              session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
              role TEXT NOT NULL,
              content TEXT NOT NULL,
              t DOUBLE PRECISION,
              metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
            """
        )
        conn.execute("""CREATE TABLE IF NOT EXISTS logins(
            token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '12 hours')""")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id, updated_at DESC)")
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_agent_messages_session_id ON agent_messages(session_id, created_at)"
        )


def user_public(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "email": row["email"],
        "display_name": row["display_name"],
        "created_at": row["created_at"].isoformat()
        if hasattr(row["created_at"], "isoformat")
        else row["created_at"],
    }


def session_public(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "user_id": row["user_id"],
        "title": row["title"],
        "scenario": row["scenario"],
        "situation": row["situation"],
        "focus_goals": row["focus_goals"] or [],
        "source": row["source"],
        "status": row["status"],
        "last_report": row["last_report"],
        "interview": row["interview"],
        "created_at": row["created_at"].isoformat()
        if hasattr(row["created_at"], "isoformat")
        else row["created_at"],
        "updated_at": row["updated_at"].isoformat()
        if hasattr(row["updated_at"], "isoformat")
        else row["updated_at"],
    }


def message_public(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "session_id": row["session_id"],
        "role": row["role"],
        "content": row["content"],
        "t": row["t"],
        "metadata": row["metadata"] or {},
        "created_at": row["created_at"].isoformat()
        if hasattr(row["created_at"], "isoformat")
        else row["created_at"],
    }


def update_display_name(user_id: str, display_name: str) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute(
            """UPDATE users SET display_name = %s WHERE id = %s
               RETURNING id, email, display_name, created_at""",
            (display_name, user_id),
        ).fetchone()
        if not row:
            raise PermissionError
        return user_public(row)


def create_user(email: str, password: str, display_name: str) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute(
            """
            INSERT INTO users (id, email, display_name, password_hash)
            VALUES (%s, %s, %s, %s)
            RETURNING id, email, display_name, created_at
            """,
            (new_id("user"), email.lower().strip(), display_name.strip(), hash_password(password)),
        ).fetchone()
    return user_public(row)


def authenticate_user(email: str, password: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT id, email, display_name, password_hash, created_at FROM users WHERE email = %s",
            (email.lower().strip(),),
        ).fetchone()
    if not row or not verify_password(password, row["password_hash"]):
        return None
    if not row["password_hash"].startswith("scrypt-v1$"):
        with get_conn() as conn:
            conn.execute(
                "UPDATE users SET password_hash=%s WHERE id=%s AND password_hash=%s",
                (hash_password(password), row["id"], row["password_hash"]),
            )
    return user_public(row)


def upsert_session(payload: dict[str, Any], request_id: uuid.UUID | None = None) -> dict[str, Any]:
    # Scope creation retries to the authenticated user and let the primary key serialize them.
    if request_id is not None:
        session_id = "sess_" + uuid.uuid5(request_id, payload["user_id"]).hex
    else:
        session_id = payload.get("id") or new_id("sess")
    with get_conn() as conn:
        row = conn.execute(
            """
            INSERT INTO sessions (id, user_id, title, scenario, situation, focus_goals, source, status, last_report, interview)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (id) DO UPDATE SET
              title = EXCLUDED.title,
              scenario = EXCLUDED.scenario,
              situation = EXCLUDED.situation,
              focus_goals = EXCLUDED.focus_goals,
              source = EXCLUDED.source,
              status = EXCLUDED.status,
              last_report = COALESCE(EXCLUDED.last_report, sessions.last_report),
              interview = COALESCE(EXCLUDED.interview, sessions.interview),
              updated_at = now()
            WHERE sessions.user_id = EXCLUDED.user_id AND %s
            RETURNING *
            """,
            (
                session_id,
                payload["user_id"],
                payload["title"],
                payload["scenario"],
                payload.get("situation") or payload["scenario"],
                Jsonb(payload.get("focus_goals") or []),
                payload.get("source") or "live",
                payload.get("status") or "ready",
                Jsonb(payload["last_report"]) if payload.get("last_report") is not None else None,
                Jsonb(payload["interview"]) if payload.get("interview") is not None else None,
                request_id is None,
            ),
        ).fetchone()
        if request_id is not None and not row:
            # Never replay the original fields over a completed session or an erased interview.
            row = conn.execute(
                "SELECT * FROM sessions WHERE id = %s AND user_id = %s",
                (session_id, payload["user_id"]),
            ).fetchone()
    if not row:
        raise PermissionError
    return session_public(row)


def session_setup(session_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT focus_goals, interview FROM sessions WHERE id = %s", (session_id,)).fetchone()
    return {"focus_goals": (row and row["focus_goals"]) or [], "interview": row and row["interview"]}


def clear_interview(session_id: str) -> None:
    with get_conn() as conn:
        # Older clients copied the application into both labels. Preserve unrelated
        # custom names and the recording/report the deletion dialog promises to keep.
        conn.execute(
            """
            UPDATE sessions SET
                title = CASE WHEN title = labels.generated THEN 'AI 면접' ELSE title END,
                situation = CASE WHEN situation = labels.generated THEN 'AI 면접' ELSE situation END,
                interview = NULL, updated_at = now()
            FROM (SELECT id AS sid, concat_ws(' ', nullif(interview->>'company', ''),
                    nullif(interview->>'role', ''), '면접') AS generated
                  FROM sessions WHERE id = %s AND interview IS NOT NULL) labels
            WHERE sessions.id = labels.sid
            """,
            (session_id,),
        )


def list_sessions(user_id: str) -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM sessions WHERE user_id = %s ORDER BY updated_at DESC LIMIT 50",
            (user_id,),
        ).fetchall()
    return [session_public(row) for row in rows]


def save_message(
    session_id: str, role: str, content: str, t: float | None, metadata: dict[str, Any]
) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute(
            """
            INSERT INTO agent_messages (id, session_id, role, content, t, metadata)
            VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING *
            """,
            (new_id("msg"), session_id, role, content, t, Jsonb(metadata or {})),
        ).fetchone()
        conn.execute("UPDATE sessions SET updated_at = now() WHERE id = %s", (session_id,))
    return message_public(row)


def list_messages(session_id: str) -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT * FROM (
              SELECT * FROM agent_messages WHERE session_id = %s ORDER BY created_at DESC LIMIT 200
            ) latest ORDER BY created_at ASC
            """,
            (session_id,),
        ).fetchall()
    return [message_public(row) for row in rows]
