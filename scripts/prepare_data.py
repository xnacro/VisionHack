"""Prepare Caralays local practice data from a saved GrowthX handbook HTML."""
import base64
import csv
import io
import sqlite3
import sys
import zipfile
from pathlib import Path

SOURCE = Path(sys.argv[1]).read_text(encoding="utf-8-sig")
LOCAL = Path(__file__).resolve().parents[1] / "server" / "private"
LOCAL.mkdir(exist_ok=True)


def archive(name):
    prefix, marker, _ = SOURCE.partition(f'download="{name}"')
    if not marker:
        raise ValueError(f"Missing download: {name}")
    encoded = prefix.rsplit("base64,", 1)[1].split('"')[0]
    return zipfile.ZipFile(io.BytesIO(base64.b64decode(encoded, validate=True)))


def prepare(db):
    db.execute("BEGIN")
    db.execute("CREATE TABLE IF NOT EXISTS transcripts (id INTEGER PRIMARY KEY, body TEXT NOT NULL)")
    db.execute("""CREATE TABLE IF NOT EXISTS products (
        product_id TEXT PRIMARY KEY, product_name TEXT, brand_name TEXT, frame_shape TEXT,
        frame_size TEXT, frame_color TEXT, frame_material TEXT, lenskart_price REAL,
        catalog_frame_width_mm REAL)""")
    db.execute("DELETE FROM transcripts")
    db.execute("DELETE FROM products")
    with archive("track07_store_interactions.zip") as z:
        for i, name in enumerate(sorted(z.namelist()), 1):
            body = z.read(name).decode("utf-8-sig").strip()
            db.execute("INSERT INTO transcripts VALUES (?,?)", (i, body))
    # Optional catalog from Tracks 02/04/05. No shopper or prescription fields.
    with archive("odin_synthetic_customers_real_catalog.zip") as z:
        with z.open(z.namelist()[0]) as f:
            rows = csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))
            fields = [r[1] for r in db.execute("PRAGMA table_info(products)")]
            for row in rows:
                db.execute("""INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?)
                    ON CONFLICT(product_id) DO NOTHING""", [row[k].strip() or None for k in fields])
    for table in ("transcripts", "products"):
        print(table, db.execute(f"SELECT count(*) FROM {table}").fetchone()[0])


if __name__ == "__main__":
    conn = sqlite3.connect(LOCAL / "caralays.sqlite3")
    try:
        with conn:
            prepare(conn)
    finally:
        conn.close()
