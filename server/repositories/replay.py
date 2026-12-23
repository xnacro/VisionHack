import json
import os
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

from .catalog import DB

REPLAY_DB = (
    Path("/tmp/caralays_replay.sqlite3") if os.getenv("VERCEL") else DB.with_name("replay.sqlite3")
)
RULE_VERSION = "rules-v2"


def _ensure(db):
    db.execute(
        """CREATE TABLE IF NOT EXISTS replay_events (
            event_id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            event_type TEXT NOT NULL,
            title TEXT NOT NULL,
            needs_json TEXT NOT NULL,
            action TEXT,
            status TEXT,
            product_id TEXT,
            discount INTEGER NOT NULL DEFAULT 0,
            reasons_json TEXT NOT NULL DEFAULT '[]',
            engine TEXT,
            rule_version TEXT NOT NULL,
            model_version TEXT,
            elapsed_ms REAL,
            created_at TEXT NOT NULL,
            risk_tier TEXT,
            trace_json TEXT NOT NULL DEFAULT '[]'
        )"""
    )
    cols = {row[1] for row in db.execute("PRAGMA table_info(replay_events)").fetchall()}
    if "risk_tier" not in cols:
        db.execute("ALTER TABLE replay_events ADD COLUMN risk_tier TEXT")
    if "trace_json" not in cols:
        db.execute("ALTER TABLE replay_events ADD COLUMN trace_json TEXT NOT NULL DEFAULT '[]'")


def save_event(
    session_id: str,
    event_type: str,
    title: str,
    needs: dict,
    action: str | None = None,
    status: str | None = None,
    product_id: str | None = None,
    discount: int = 0,
    reasons: list[str] | None = None,
    engine: str | None = None,
    model_version: str | None = None,
    elapsed_ms: float | None = None,
    created_at: str | None = None,
    risk_tier: str | None = None,
    trace: list[dict] | None = None,
) -> dict:
    """Persist minimal decision metadata only — never raw audio or full transcripts."""
    event_id = str(uuid4())
    ts = created_at or datetime.now(timezone.utc).isoformat()
    REPLAY_DB.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(REPLAY_DB)) as db, db:
        _ensure(db)
        db.execute(
            """INSERT INTO replay_events
               (event_id, session_id, event_type, title, needs_json, action, status,
                product_id, discount, reasons_json, engine, rule_version, model_version,
                elapsed_ms, created_at, risk_tier, trace_json)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                event_id,
                session_id,
                event_type,
                title[:200],
                json.dumps(needs, ensure_ascii=False),
                action,
                status,
                product_id,
                int(discount),
                json.dumps(reasons or [], ensure_ascii=False),
                engine,
                RULE_VERSION,
                model_version,
                elapsed_ms,
                ts,
                risk_tier,
                json.dumps(trace or [], ensure_ascii=False),
            ),
        )
    return {
        "event_id": event_id,
        "session_id": session_id,
        "event_type": event_type,
        "title": title[:200],
        "needs": needs,
        "action": action,
        "status": status,
        "product_id": product_id,
        "discount": int(discount),
        "reasons": reasons or [],
        "engine": engine,
        "rule_version": RULE_VERSION,
        "model_version": model_version,
        "elapsed_ms": elapsed_ms,
        "created_at": ts,
        "risk_tier": risk_tier,
        "trace": trace or [],
    }


def list_events(session_id: str | None = None, limit: int = 100) -> list[dict]:
    if not REPLAY_DB.exists():
        return []
    safe_limit = max(1, min(int(limit), 500))
    with closing(sqlite3.connect(REPLAY_DB)) as db:
        exists = db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='replay_events'"
        ).fetchone()
        if not exists:
            return []
        cols = {row[1] for row in db.execute("PRAGMA table_info(replay_events)").fetchall()}
        extra = "risk_tier, trace_json" if {"risk_tier", "trace_json"} <= cols else "NULL, '[]'"
        if session_id:
            rows = db.execute(
                f"""SELECT event_id, session_id, event_type, title, needs_json, action, status,
                           product_id, discount, reasons_json, engine, rule_version, model_version,
                           elapsed_ms, created_at, {extra}
                    FROM replay_events WHERE session_id = ?
                    ORDER BY created_at DESC LIMIT ?""",
                (session_id, safe_limit),
            ).fetchall()
        else:
            rows = db.execute(
                f"""SELECT event_id, session_id, event_type, title, needs_json, action, status,
                           product_id, discount, reasons_json, engine, rule_version, model_version,
                           elapsed_ms, created_at, {extra}
                    FROM replay_events ORDER BY created_at DESC LIMIT ?""",
                (safe_limit,),
            ).fetchall()
    return [
        {
            "event_id": r[0],
            "session_id": r[1],
            "event_type": r[2],
            "title": r[3],
            "needs": json.loads(r[4]),
            "action": r[5],
            "status": r[6],
            "product_id": r[7],
            "discount": r[8],
            "reasons": json.loads(r[9]),
            "engine": r[10],
            "rule_version": r[11],
            "model_version": r[12],
            "elapsed_ms": r[13],
            "created_at": r[14],
            "risk_tier": r[15],
            "trace": json.loads(r[16] or "[]"),
        }
        for r in rows
    ]


def build_context_graph(session_id: str) -> dict:
    """Build a traversable entity-relationship context graph from persisted session state."""
    events = list_events(session_id=session_id, limit=50)
    if not events:
        return {"session_id": session_id, "event_count": 0, "nodes": [], "edges": []}
    latest = events[0]
    needs = latest["needs"]
    nodes = [
        {"id": f"session:{session_id}", "type": "session", "label": session_id, "events": len(events)},
    ]
    edges = []
    for field in ("budget", "size", "color", "shape", "max_days", "rx"):
        val = needs.get(field)
        if val in (None, "", "Unknown"):
            continue
        node_id = f"constraint:{field}"
        nodes.append({"id": node_id, "type": "constraint", "field": field, "value": val})
        edges.append({"from": f"session:{session_id}", "to": node_id, "rel": "REQUIRES"})
    for field, values in (needs.get("excluded") or {}).items():
        if not values:
            continue
        node_id = f"excluded:{field}"
        nodes.append({"id": node_id, "type": "exclusion", "field": field, "values": values})
        edges.append({"from": f"session:{session_id}", "to": node_id, "rel": "EXCLUDES"})
    if latest.get("product_id"):
        pnode = f"sku:{latest['product_id']}"
        nodes.append(
            {"id": pnode, "type": "product", "sku": latest["product_id"], "status": latest.get("status")}
        )
        edges.append({"from": f"session:{session_id}", "to": pnode, "rel": "EVALUATED_OFFER"})
    action_label = latest.get("action") or latest.get("status") or latest.get("title")
    anode = f"decision:{latest['event_id']}"
    nodes.append(
        {
            "id": anode,
            "type": "decision",
            "label": action_label,
            "risk_tier": latest.get("risk_tier") or "auto",
            "rule_version": latest["rule_version"],
        }
    )
    for n in nodes[1:-1]:
        edges.append({"from": n["id"], "to": anode, "rel": "GROUNDS"})
    return {
        "session_id": session_id,
        "event_count": len(events),
        "latest_event_id": latest["event_id"],
        "updated_at": latest["created_at"],
        "nodes": nodes,
        "edges": edges,
    }


def delete_event(event_id: str) -> bool:
    if not REPLAY_DB.exists():
        return False
    with closing(sqlite3.connect(REPLAY_DB)) as db, db:
        exists = db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='replay_events'"
        ).fetchone()
        if not exists:
            return False
        return db.execute("DELETE FROM replay_events WHERE event_id = ?", (event_id,)).rowcount > 0


def delete_session(session_id: str) -> int:
    if not REPLAY_DB.exists():
        return 0
    with closing(sqlite3.connect(REPLAY_DB)) as db, db:
        exists = db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='replay_events'"
        ).fetchone()
        if not exists:
            return 0
        return db.execute("DELETE FROM replay_events WHERE session_id = ?", (session_id,)).rowcount


def purge_older_than(days: int) -> int:
    if not REPLAY_DB.exists():
        return 0
    cutoff = (datetime.now(timezone.utc) - timedelta(days=max(0, days))).isoformat()
    with closing(sqlite3.connect(REPLAY_DB)) as db, db:
        exists = db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='replay_events'"
        ).fetchone()
        if not exists:
            return 0
        return db.execute("DELETE FROM replay_events WHERE created_at < ?", (cutoff,)).rowcount
