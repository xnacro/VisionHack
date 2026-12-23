import os
import sqlite3
from contextlib import closing
from itertools import product
from pathlib import Path
from zlib import crc32

DB = Path(__file__).resolve().parents[1] / "private" / "caralays.sqlite3"
DEMO = "Mujhe black rectangular frame chahiye, medium size. Budget ₹2,500 hai."
PRACTICE = DB.exists() and not os.getenv("VERCEL") and os.getenv("CARALAYS_DEMO") != "1"


def examples():
    conversations = {
        1: DEMO,
        2: "मुझे गोल काला चश्मा चाहिए। बजट दो हजार है। मीडियम साइज।",
        3: "Transparent square frames please. Wide size, budget 3000.",
        4: "I saw this for ₹3,200. I need a medium brown frame.",
        5: "Black or blue, budget 1500, actually budget 2000.",
    }
    frames = []
    for color, shape, size in product(
        ("Black", "Brown", "Transparent", "Blue"),
        ("Rectangle", "Round", "Square", "Aviator"),
        ("Medium", "Wide", "Narrow"),
    ):
        for style, price, qty, days in [
            ("Aster", 1290, 4, 1),
            ("Cove", 1750, 2, 3),
            ("Rowan", 2190, 1, 2),
            ("Reed", 990, 0, 1),
            ("Atlas", 3290, 3, 2),
        ]:
            sku = f"CL-{len(frames) + 101}"
            frames.append(
                dict(
                    id=sku,
                    name=f"{style} {shape}",
                    color=color,
                    shape=shape,
                    size=size,
                    price=price,
                    stock=qty,
                    days=days,
                )
            )
    return conversations, frames


def load():
    if not PRACTICE:
        return examples()
    with closing(sqlite3.connect(DB.as_uri() + "?mode=ro", uri=True)) as db:
        transcripts = dict(db.execute("SELECT id, body FROM transcripts ORDER BY id"))
        rows = db.execute("""SELECT product_id, product_name, frame_color, frame_shape,
                          frame_size, lenskart_price FROM products""")
        frames = []
        for pid, name, color, shape, size, price in rows:
            seed = crc32(str(pid).encode())
            frames.append(
                dict(
                    id=str(pid),
                    name=name or str(pid),
                    color=color,
                    shape=shape,
                    size=size,
                    price=price,
                    stock=seed % 4,
                    days=1 + (seed // 4) % 5,
                )
            )
    return transcripts, frames
