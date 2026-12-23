import os
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone

from pathlib import Path
from .catalog import DB

AUDIT_DB = Path("/tmp/caralays_audit.sqlite3") if os.getenv("VERCEL") else DB.with_name("audit.sqlite3")
DEFAULT_RETENTION_DAYS = int(os.getenv("CARALAYS_RETENTION_DAYS", "30"))


def _ensure(db):
    db.execute(
        """CREATE TABLE IF NOT EXISTS access_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            event_type TEXT NOT NULL,
            resource TEXT NOT NULL,
            actor TEXT NOT NULL,
            role TEXT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL
        )"""
    )


def log_event(
    event_type: str,
    resource: str,
    actor: str = "local-anonymous",
    role: str = "associate",
    status: str = "ok",
    created_at: str | None = None,
):
    """Store minimal access metadata only. Never log raw audio or transcript text."""
    ts = created_at or datetime.now(timezone.utc).isoformat()
    AUDIT_DB.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(AUDIT_DB)) as db, db:
        _ensure(db)
        db.execute(
            """INSERT INTO access_logs (event_type, resource, actor, role, status, created_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (event_type, resource, actor, role, status, ts),
        )


def list_events(limit: int = 100) -> list[dict]:
    if not AUDIT_DB.exists():
        return []
    safe_limit = max(1, min(int(limit), 500))
    with closing(sqlite3.connect(AUDIT_DB)) as db:
        exists = db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='access_logs'"
        ).fetchone()
        if not exists:
            return []
        rows = db.execute(
            """SELECT id, event_type, resource, actor, role, status, created_at
               FROM access_logs ORDER BY id DESC LIMIT ?""",
            (safe_limit,),
        ).fetchall()
    return [
        {
            "id": r[0],
            "event_type": r[1],
            "resource": r[2],
            "actor": r[3],
            "role": r[4],
            "status": r[5],
            "created_at": r[6],
        }
        for r in rows
    ]


def purge_older_than(days: int = DEFAULT_RETENTION_DAYS) -> int:
    if not AUDIT_DB.exists():
        return 0
    cutoff = (datetime.now(timezone.utc) - timedelta(days=max(0, days))).isoformat()
    with closing(sqlite3.connect(AUDIT_DB)) as db, db:
        exists = db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='access_logs'"
        ).fetchone()
        if not exists:
            return 0
        cursor = db.execute("DELETE FROM access_logs WHERE created_at < ?", (cutoff,))
        return cursor.rowcount
