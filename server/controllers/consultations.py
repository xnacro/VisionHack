from time import perf_counter

from fastapi import APIRouter, HTTPException

from ..models.consultation import Input, Needs, Turn, Offer
from ..services.recovery import compare
from ..services.context import update
from ..services.speech import ready
from ..repositories.catalog import PRACTICE, DEMO, load
from ..services.language import LOCAL, MODEL, available, interpret
from ..services.recommendations import decide

router = APIRouter(prefix="/api")
transcripts, products = load()
inventory = {p["id"]: p for p in products}
options = {k: sorted({p[k] for p in products if p[k]}) for k in ("color","shape","size")}


@router.get("/library")
def library():
    return {"hosted": not LOCAL, "ids": list(transcripts), "count": len(products), "demo": DEMO,
            "source": "Practice catalog" if PRACTICE else "Synthetic demo",
            "options": options, "voice": ready(), "model": MODEL if available() else None}


@router.get("/transcripts/{key}")
def transcript(key: int):
    if key not in transcripts:
        raise HTTPException(404, "Unknown transcript")
    return {"text": transcripts[key]}


@router.post("/extract")
def parse(data: Input):
    return interpret(data.text, options, data.use_model)


@router.post("/check")
def check(needs: Needs):
    start = perf_counter()
    result = decide(products, needs)
    return {**result, "ms": round((perf_counter()-start)*1000, 2)}


@router.post("/turn")
def turn(data: Turn):
    return update(data, options)


@router.get("/catalog")
def catalog():
    return products


@router.post("/offer")
def offer(data: Offer):
    product = inventory.get(data.product_id)
    if not product:
        raise HTTPException(404, "Unknown frame")
    start = perf_counter()
    decision = compare(products, product, data)
    return {**decision, "ms": round((perf_counter() - start) * 1000, 2)}
