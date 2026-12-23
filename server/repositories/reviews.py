import json
import sqlite3
from contextlib import closing
from hashlib import sha256

from .catalog import DB

REVIEWS = DB.with_name("reviews.sqlite3")
FIELDS = ("color", "shape", "size", "budget", "max_days")


def key_for(text):
    return sha256(text.encode("utf8")).hexdigest()


def save(text, needs):
    with closing(sqlite3.connect(REVIEWS)) as db, db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS reviews (source TEXT PRIMARY KEY, expected TEXT NOT NULL)"
        )
        values = {field: getattr(needs, field) for field in FIELDS}
        db.execute(
            "INSERT OR REPLACE INTO reviews VALUES (?, ?)", (key_for(text), json.dumps(values))
        )


def read():
    if not REVIEWS.exists():
        return {}
    with closing(sqlite3.connect(REVIEWS)) as db:
        return {key: json.loads(expected) for key, expected in db.execute("SELECT * FROM reviews")}
