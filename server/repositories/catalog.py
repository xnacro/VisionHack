from contextlib import closing
from pathlib import Path
import sqlite3
from zlib import crc32

DB = Path(__file__).resolve().parents[1] / "private" / "caralays.sqlite3"
DEMO = "Mujhe black rectangular frame chahiye, medium size. Budget ₹2,500 hai."


def load():
    if not DB.exists():
        return {1: DEMO}, [dict(name="Demo " + str(i), color="Black", shape="Rectangle",
            size="Medium", price=price, stock=i != 2) for i, price in enumerate([1200, 2000, 900, 3200])]
    with closing(sqlite3.connect(DB.as_uri() + "?mode=ro", uri=True)) as db:
        transcripts = dict(db.execute("SELECT id, body FROM transcripts ORDER BY id"))
        rows = db.execute("""SELECT product_id, product_name, frame_color, frame_shape,
                          frame_size, lenskart_price FROM products""")
        products = [dict(name=name or str(pid), color=color, shape=shape, size=size,
                         price=price, stock=crc32(str(pid).encode()) % 4 != 0)
                    for pid,name,color,shape,size,price in rows]
    return transcripts, products
