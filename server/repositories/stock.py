import os
import sqlite3
from contextlib import closing
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Protocol
from zlib import crc32

from pathlib import Path
from .catalog import DB

STOCK_DB = Path("/tmp/caralays_stock.sqlite3") if os.getenv("VERCEL") else DB.with_name("stock.sqlite3")
DEFAULT_MAX_AGE_SECONDS = int(os.getenv("CARALAYS_STOCK_MAX_AGE_SECONDS", "900"))


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _parse_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


@dataclass(frozen=True)
class StockRecord:
    sku: str
    store_id: str
    available_qty: int | None
    eta_days: int | None
    refreshed_at: str | None
    source: str = "simulated"

    def age_seconds(self, now: datetime | None = None) -> float | None:
        ts = _parse_iso(self.refreshed_at)
        if ts is None:
            return None
        return ((now or _utc_now()) - ts).total_seconds()

    def is_stale(
        self, max_age_seconds: int = DEFAULT_MAX_AGE_SECONDS, now: datetime | None = None
    ) -> bool:
        age = self.age_seconds(now)
        return age is None or age > max_age_seconds

    def to_dict(self, max_age_seconds: int = DEFAULT_MAX_AGE_SECONDS) -> dict:
        age = self.age_seconds()
        return {
            "sku": self.sku,
            "store_id": self.store_id,
            "available_qty": self.available_qty,
            "eta_days": self.eta_days,
            "refreshed_at": self.refreshed_at,
            "source": self.source,
            "age_seconds": round(age, 1) if age is not None else None,
            "stale": self.is_stale(max_age_seconds),
        }


class StockProvider(Protocol):
    def get(self, sku: str, store_id: str = "default") -> StockRecord | None: ...


class SimulatedStockProvider:
    """Deterministic local stock fallback matching catalog CRC32 simulation."""

    def __init__(self, inventory: dict[str, dict] | None = None):
        self._inventory = inventory or {}

    def get(self, sku: str, store_id: str = "default") -> StockRecord | None:
        if self._inventory and sku not in self._inventory:
            return None
        product = self._inventory.get(sku)
        if product is not None:
            qty = product.get("stock")
            days = product.get("days")
        else:
            seed = crc32(str(sku).encode())
            qty = seed % 4
            days = 1 + (seed // 4) % 5
        return StockRecord(
            sku=sku,
            store_id=store_id,
            available_qty=int(qty) if qty is not None else None,
            eta_days=int(days) if days is not None else None,
            refreshed_at=_utc_now().isoformat(),
            source="simulated",
        )


class SqliteStockProvider:
    """Local feed-backed stock store with freshness tracking and optional fallback."""

    def __init__(self, path=STOCK_DB, fallback: StockProvider | None = None):
        self.path = path
        self.fallback = fallback

    def _ensure(self, db):
        db.execute(
            """CREATE TABLE IF NOT EXISTS stock_levels (
                sku TEXT NOT NULL,
                store_id TEXT NOT NULL,
                available_qty INTEGER,
                eta_days INTEGER,
                refreshed_at TEXT NOT NULL,
                source TEXT NOT NULL DEFAULT 'feed',
                PRIMARY KEY (sku, store_id)
            )"""
        )

    def upsert(
        self,
        sku: str,
        store_id: str,
        available_qty: int | None,
        eta_days: int | None,
        refreshed_at: str | None = None,
        source: str = "feed",
    ) -> StockRecord:
        ts = refreshed_at or _utc_now().isoformat()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(self.path)) as db, db:
            self._ensure(db)
            db.execute(
                """INSERT OR REPLACE INTO stock_levels
                   (sku, store_id, available_qty, eta_days, refreshed_at, source)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (sku, store_id, available_qty, eta_days, ts, source),
            )
        return StockRecord(
            sku=sku,
            store_id=store_id,
            available_qty=available_qty,
            eta_days=eta_days,
            refreshed_at=ts,
            source=source,
        )

    def get(self, sku: str, store_id: str = "default") -> StockRecord | None:
        if self.path.exists():
            with closing(sqlite3.connect(self.path)) as db:
                exists = db.execute(
                    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='stock_levels'"
                ).fetchone()
                if exists:
                    row = db.execute(
                        """SELECT sku, store_id, available_qty, eta_days, refreshed_at, source
                           FROM stock_levels WHERE sku = ? AND store_id = ?""",
                        (sku, store_id),
                    ).fetchone()
                    if row:
                        return StockRecord(*row)
        return self.fallback.get(sku, store_id) if self.fallback else None

    def list_records(self, store_id: str | None = None) -> list[StockRecord]:
        if not self.path.exists():
            return []
        with closing(sqlite3.connect(self.path)) as db:
            exists = db.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='stock_levels'"
            ).fetchone()
            if not exists:
                return []
            if store_id:
                rows = db.execute(
                    """SELECT sku, store_id, available_qty, eta_days, refreshed_at, source
                       FROM stock_levels WHERE store_id = ? ORDER BY sku""",
                    (store_id,),
                ).fetchall()
            else:
                rows = db.execute(
                    """SELECT sku, store_id, available_qty, eta_days, refreshed_at, source
                       FROM stock_levels ORDER BY store_id, sku"""
                ).fetchall()
        return [StockRecord(*row) for row in rows]


    def get_map(self, skus: list[str], store_id: str = "default") -> dict[str, StockRecord]:
        cached: dict[str, StockRecord] = {}
        if self.path.exists():
            with closing(sqlite3.connect(self.path)) as db:
                exists = db.execute(
                    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='stock_levels'"
                ).fetchone()
                if exists:
                    rows = db.execute(
                        """SELECT sku, store_id, available_qty, eta_days, refreshed_at, source
                           FROM stock_levels WHERE store_id = ?""",
                        (store_id,),
                    ).fetchall()
                    cached = {row[0]: StockRecord(*row) for row in rows}
        result: dict[str, StockRecord] = {}
        for sku in skus:
            if sku in cached:
                result[sku] = cached[sku]
            elif self.fallback:
                rec = self.fallback.get(sku, store_id)
                if rec is not None:
                    result[sku] = rec
        return result


def build_stock_provider(inventory: dict[str, dict]) -> SqliteStockProvider:
    return SqliteStockProvider(path=STOCK_DB, fallback=SimulatedStockProvider(inventory))
