from time import perf_counter

from fastapi import APIRouter, HTTPException

from ..models.consultation import Input, Needs
from ..repositories.catalog import DB, DEMO, load
from ..services.extraction import extract
from ..services.recommendations import decide

router = APIRouter(prefix="/api")
transcripts, products = load()


@router.get("/library")
def library():
    return {"ids": list(transcripts), "count": len(products), "demo": DEMO,
            "source": "Practice catalog" if DB.exists() else "Synthetic demo",
            "options": {k: sorted({p[k] for p in products if p[k]}) for k in ("color","shape","size")}}


@router.get("/transcripts/{key}")
def transcript(key: int):
    if key not in transcripts:
        raise HTTPException(404, "Unknown transcript")
    return {"text": transcripts[key]}


@router.post("/extract")
def parse(data: Input):
    return extract(data.text)


@router.post("/check")
def check(needs: Needs):
    start = perf_counter()
    result = decide(products, needs)
    return {**result, "ms": round((perf_counter()-start)*1000, 2)}
