from time import perf_counter

from fastapi import APIRouter, HTTPException

from ..models.consultation import Input, Needs, Offer, Turn
from ..repositories.catalog import DEMO, PRACTICE, load
from ..repositories.reviews import save
from ..services.context import update
from ..services.language import LOCAL, MODEL, available, interpret
from ..services.recommendations import decide
from ..services.recovery import compare
from ..services.speech import ready
from ..services.validation import score_reviews

router = APIRouter(prefix="/api")
transcripts, products = load()
inventory = {p["id"]: p for p in products}
options = {k: sorted({p[k] for p in products if p[k]}) for k in ("color", "shape", "size")}


@router.get("/library")
def library():
    return {
        "hosted": not LOCAL,
        "ids": list(transcripts),
        "count": len(products),
        "demo": DEMO,
        "source": "Practice catalog" if PRACTICE else "Synthetic demo",
        "options": options,
        "voice": ready(),
        "model": MODEL if available() else None,
    }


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
    return {**result, "ms": round((perf_counter() - start) * 1000, 2)}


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


@router.get("/reviews")
def reviews():
    if not PRACTICE:
        raise HTTPException(404, "Practice data required")
    return score_reviews(transcripts, options)


@router.post("/reviews/{key}")
def review_transcript(key: int, expected: Needs):
    if not PRACTICE or key not in transcripts:
        raise HTTPException(404, "Practice transcript required")
    for field, values in options.items():
        value = getattr(expected, field)
        if value and value not in values:
            raise HTTPException(422, "Choose a catalog value or leave the field blank.")
    save(transcripts[key], expected)
    return score_reviews(transcripts, options)
