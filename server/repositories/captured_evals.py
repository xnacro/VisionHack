import os
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal
from uuid import uuid4

from ..models.consultation import Turn
from ..services.context import update
from .catalog import DB

EVALS_DB = (
    Path("/tmp/caralays_captured_evals.sqlite3")
    if os.getenv("VERCEL")
    else DB.with_name("captured_evals.sqlite3")
)


def _ensure(db):
    db.execute(
        """CREATE TABLE IF NOT EXISTS captured_evals (
            eval_id TEXT PRIMARY KEY,
            label TEXT NOT NULL,
            input_text TEXT NOT NULL,
            speaker TEXT NOT NULL DEFAULT 'Customer',
            expected_tier TEXT NOT NULL DEFAULT 'auto',
            note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        )"""
    )


def save_case(
    label: str,
    input_text: str,
    speaker: Literal["Customer", "Associate", "Transcript"] = "Customer",
    expected_tier: Literal["auto", "hitl", "blocked"] = "auto",
    note: str = "",
) -> dict:
    eval_id = str(uuid4())[:8]
    ts = datetime.now(timezone.utc).isoformat()
    EVALS_DB.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(EVALS_DB)) as db, db:
        _ensure(db)
        db.execute(
            """INSERT INTO captured_evals
               (eval_id, label, input_text, speaker, expected_tier, note, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (eval_id, label[:120], input_text[:2000], speaker, expected_tier, note[:300], ts),
        )
    return {
        "eval_id": eval_id,
        "label": label[:120],
        "input_text": input_text[:2000],
        "speaker": speaker,
        "expected_tier": expected_tier,
        "note": note[:300],
        "created_at": ts,
    }


def list_cases(limit: int = 100) -> list[dict]:
    if not EVALS_DB.exists():
        return []
    safe_limit = max(1, min(int(limit), 200))
    with closing(sqlite3.connect(EVALS_DB)) as db:
        exists = db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='captured_evals'"
        ).fetchone()
        if not exists:
            return []
        rows = db.execute(
            """SELECT eval_id, label, input_text, speaker, expected_tier, note, created_at
               FROM captured_evals ORDER BY created_at DESC LIMIT ?""",
            (safe_limit,),
        ).fetchall()
    return [
        {
            "eval_id": r[0],
            "label": r[1],
            "input_text": r[2],
            "speaker": r[3],
            "expected_tier": r[4],
            "note": r[5],
            "created_at": r[6],
        }
        for r in rows
    ]


def delete_case(eval_id: str) -> bool:
    if not EVALS_DB.exists():
        return False
    with closing(sqlite3.connect(EVALS_DB)) as db, db:
        exists = db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='captured_evals'"
        ).fetchone()
        if not exists:
            return False
        return db.execute("DELETE FROM captured_evals WHERE eval_id = ?", (eval_id,)).rowcount > 0


def run_cases(options: dict) -> dict:
    cases = list_cases(200)
    results = []
    passed = 0
    for case in cases:
        res = update(Turn(text=case["input_text"], speaker=case["speaker"]), options)
        actual_tier = res["risk_tier"]
        ok = actual_tier == case["expected_tier"]
        passed += int(ok)
        results.append(
            {
                "eval_id": case["eval_id"],
                "label": case["label"],
                "expected_tier": case["expected_tier"],
                "actual_tier": actual_tier,
                "pass": ok,
                "elapsed_ms": res["elapsed_ms"],
                "alerts": res["warnings"],
            }
        )
    return {
        "total": len(results),
        "passed": passed,
        "results": results,
    }
