import hashlib
import json
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import os
from pathlib import Path
from .catalog import DB

APPROVALS_DB = (
    Path("/tmp/caralays_approvals.sqlite3") if os.getenv("VERCEL") else DB.with_name("approvals.sqlite3")
)
DEFAULT_TTL_MINUTES = 30


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _ensure(db):
    db.execute(
        """CREATE TABLE IF NOT EXISTS approvals (
            approval_id TEXT PRIMARY KEY,
            status TEXT NOT NULL,
            product_id TEXT NOT NULL,
            price REAL,
            discount INTEGER NOT NULL,
            store_id TEXT NOT NULL,
            needs_hash TEXT NOT NULL,
            offer_hash TEXT NOT NULL,
            policy_version TEXT NOT NULL,
            reason TEXT NOT NULL DEFAULT '',
            requested_by TEXT NOT NULL,
            decided_by TEXT,
            note TEXT,
            created_at TEXT NOT NULL,
            decided_at TEXT,
            expires_at TEXT NOT NULL
        )"""
    )


def compute_needs_hash(needs_dict: dict) -> str:
    canonical = json.dumps(needs_dict, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(canonical.encode("utf8")).hexdigest()


def compute_offer_hash(
    product_id: str,
    price: float | None,
    discount: int,
    store_id: str,
    needs_dict: dict,
    policy_version: str,
) -> str:
    payload = {
        "product_id": product_id,
        "price": price,
        "discount": int(discount),
        "store_id": store_id,
        "needs_hash": compute_needs_hash(needs_dict),
        "policy_version": policy_version,
    }
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode("utf8")).hexdigest()


def _row_to_dict(row) -> dict:
    return {
        "approval_id": row[0],
        "status": row[1],
        "product_id": row[2],
        "price": row[3],
        "discount": row[4],
        "store_id": row[5],
        "needs_hash": row[6],
        "offer_hash": row[7],
        "policy_version": row[8],
        "reason": row[9],
        "requested_by": row[10],
        "decided_by": row[11],
        "note": row[12],
        "created_at": row[13],
        "decided_at": row[14],
        "expires_at": row[15],
    }


def create(
    product_id: str,
    price: float | None,
    discount: int,
    store_id: str,
    needs_dict: dict,
    policy_version: str,
    requested_by: str,
    reason: str = "",
    ttl_minutes: int = DEFAULT_TTL_MINUTES,
) -> dict:
    approval_id = str(uuid4())
    now = _utc_now()
    expires_at = (now + timedelta(minutes=ttl_minutes)).isoformat()
    needs_hash = compute_needs_hash(needs_dict)
    offer_hash = compute_offer_hash(
        product_id, price, discount, store_id, needs_dict, policy_version
    )
    row = (
        approval_id,
        "pending",
        product_id,
        price,
        int(discount),
        store_id,
        needs_hash,
        offer_hash,
        policy_version,
        reason.strip(),
        requested_by,
        None,
        None,
        now.isoformat(),
        None,
        expires_at,
    )
    APPROVALS_DB.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(APPROVALS_DB)) as db, db:
        _ensure(db)
        db.execute(
            """INSERT INTO approvals VALUES
               (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            row,
        )
    return _row_to_dict(row)


def get(approval_id: str) -> dict | None:
    if not APPROVALS_DB.exists():
        return None
    with closing(sqlite3.connect(APPROVALS_DB)) as db:
        exists = db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='approvals'"
        ).fetchone()
        if not exists:
            return None
        row = db.execute(
            "SELECT * FROM approvals WHERE approval_id = ?", (approval_id,)
        ).fetchone()
    return _row_to_dict(row) if row else None


def list_all(status: str | None = None, limit: int = 100) -> list[dict]:
    if not APPROVALS_DB.exists():
        return []
    safe_limit = max(1, min(int(limit), 500))
    with closing(sqlite3.connect(APPROVALS_DB)) as db:
        exists = db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='approvals'"
        ).fetchone()
        if not exists:
            return []
        if status:
            rows = db.execute(
                "SELECT * FROM approvals WHERE status = ? ORDER BY created_at DESC LIMIT ?",
                (status, safe_limit),
            ).fetchall()
        else:
            rows = db.execute(
                "SELECT * FROM approvals ORDER BY created_at DESC LIMIT ?", (safe_limit,)
            ).fetchall()
    return [_row_to_dict(r) for r in rows]


def decide(approval_id: str, decision: str, decided_by: str, note: str = "") -> dict | None:
    if not APPROVALS_DB.exists():
        return None
    ts = _utc_now().isoformat()
    with closing(sqlite3.connect(APPROVALS_DB)) as db, db:
        exists = db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='approvals'"
        ).fetchone()
        if not exists:
            return None
        db.execute(
            """UPDATE approvals
               SET status = ?, decided_by = ?, note = ?, decided_at = ?
               WHERE approval_id = ?""",
            (decision, decided_by, note.strip(), ts, approval_id),
        )
        row = db.execute(
            "SELECT * FROM approvals WHERE approval_id = ?", (approval_id,)
        ).fetchone()
    return _row_to_dict(row) if row else None


def is_expired(record: dict, now: datetime | None = None) -> bool:
    try:
        expiry = datetime.fromisoformat(record["expires_at"])
        if not expiry.tzinfo:
            expiry = expiry.replace(tzinfo=timezone.utc)
        return (now or _utc_now()) > expiry
    except (KeyError, ValueError, TypeError):
        return True
