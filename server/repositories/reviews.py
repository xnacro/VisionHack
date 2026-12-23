import json
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from hashlib import sha256

import os
from pathlib import Path
from .catalog import DB

REVIEWS = Path("/tmp/caralays_reviews.sqlite3") if os.getenv("VERCEL") else DB.with_name("reviews.sqlite3")
FIELDS = ("color", "shape", "size", "budget", "max_days")
DEFAULT_META = {
    "rx": None,
    "excluded": {},
    "acceptable_actions": [],
    "disallowed_offers": [],
    "evidence": "",
    "split": None,
    "reviewer": "",
    "updated_at": None,
}


def key_for(text):
    return sha256(text.encode("utf8")).hexdigest()


def default_split(key_hex: str) -> str:
    """Deterministic 60 / 20 / 20 conversation-level split from SHA-256 key."""
    bucket = int(key_hex[:8], 16) % 100
    if bucket < 60:
        return "dev"
    if bucket < 80:
        return "val"
    return "final"


def _normalize(record: dict, source_key: str) -> dict:
    merged = {field: record.get(field, None if field in ("budget", "max_days") else "") for field in FIELDS}
    for meta_key, default_value in DEFAULT_META.items():
        value = record.get(meta_key, default_value)
        if value is None and isinstance(default_value, (list, dict, str)):
            value = type(default_value)()
        merged[meta_key] = value
    if merged["split"] not in ("dev", "val", "final"):
        merged["split"] = default_split(source_key)
    return merged


def save(text, label, split: str | None = None, reviewer: str = ""):
    source = key_for(text)
    payload = {field: getattr(label, field) for field in FIELDS}
    payload["rx"] = getattr(label, "rx", None) if type(label).__name__ != "Needs" else None
    payload["excluded"] = dict(getattr(label, "excluded", {}) or {})
    payload["acceptable_actions"] = [
        a.strip() for a in (getattr(label, "acceptable_actions", None) or []) if a.strip()
    ]
    payload["disallowed_offers"] = [
        o.strip() for o in (getattr(label, "disallowed_offers", None) or []) if o.strip()
    ]
    payload["evidence"] = (getattr(label, "evidence", "") or "").strip()
    chosen_split = split or getattr(label, "split", None) or default_split(source)
    payload["split"] = chosen_split if chosen_split in ("dev", "val", "final") else default_split(source)
    payload["reviewer"] = (reviewer or getattr(label, "reviewer", "") or "").strip()
    payload["updated_at"] = datetime.now(timezone.utc).isoformat()
    REVIEWS.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(REVIEWS)) as db, db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS reviews (source TEXT PRIMARY KEY, expected TEXT NOT NULL)"
        )
        db.execute(
            "INSERT OR REPLACE INTO reviews VALUES (?, ?)",
            (source, json.dumps(payload, ensure_ascii=False)),
        )
    return _normalize(payload, source)


def read():
    if not REVIEWS.exists():
        return {}
    with closing(sqlite3.connect(REVIEWS)) as db:
        rows = db.execute("SELECT source, expected FROM reviews").fetchall()
    return {source: _normalize(json.loads(expected), source) for source, expected in rows}


def delete(text: str) -> bool:
    if not REVIEWS.exists():
        return False
    source = key_for(text)
    with closing(sqlite3.connect(REVIEWS)) as db, db:
        exists = db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='reviews'"
        ).fetchone()
        if not exists:
            return False
        cursor = db.execute("DELETE FROM reviews WHERE source = ?", (source,))
        return cursor.rowcount > 0
