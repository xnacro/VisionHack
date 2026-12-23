from time import perf_counter

from fastapi import APIRouter, Depends, HTTPException

from ..models.consultation import APPROVED_ACTIONS, Input, Needs, Offer, ReviewLabel, Split, Turn
from pydantic import BaseModel, Field
from ..repositories import audit
from ..repositories.catalog import DEMO, PRACTICE, load
from ..repositories.reviews import save
from ..repositories.stock import build_stock_provider
from ..services.auth import Actor, optional_or_required_actor
from ..services.context import update
from ..services.guards import POLICY_VERSION, guard
from ..services.language import LOCAL, MODEL, available, interpret
from ..services.promises import eta_date_label
from ..services.recommendations import decide
from ..services.recovery import compare
from ..services.speech import ready
from ..services.validation import score_reviews


class SimulationRequest(BaseModel):
    needs: Needs
    budget_override: int | None = Field(None, ge=1, le=1000000)
    max_days_override: int | None = Field(None, ge=1, le=30)
    rx_override: str | None = None
    in_stock_only: bool = True
    product_id: str | None = None
    discount: int = Field(0, ge=0, le=100)

router = APIRouter(prefix="/api")
transcripts, products = load()
inventory = {p["id"]: p for p in products}
stock_provider = build_stock_provider(inventory)
def _dedupe_options(rows):
    out = {}
    for key in ("color", "shape", "size"):
        seen = {}
        for row in rows:
            raw = (row.get(key) or "").strip()
            if not raw:
                continue
            norm = raw.casefold()
            if norm not in seen or (seen[norm].isupper() and not raw.isupper()):
                seen[norm] = raw
        out[key] = sorted(seen.values(), key=str.casefold)
    return out


options = _dedupe_options(products)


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
        "policy_version": POLICY_VERSION,
        "approved_actions": list(APPROVED_ACTIONS),
    }


@router.get("/transcripts/{key}")
def transcript(key: int, actor: Actor = Depends(optional_or_required_actor)):
    if key not in transcripts:
        audit.log_event("transcript_read", str(key), actor.user_id, actor.role, "not_found")
        raise HTTPException(404, "Unknown transcript")
    audit.log_event("transcript_read", str(key), actor.user_id, actor.role, "ok")
    return {"text": transcripts[key]}


@router.post("/extract")
def parse(data: Input):
    return interpret(data.text, options, data.use_model)


@router.post("/check")
def check(needs: Needs):
    start = perf_counter()
    result = decide(products, needs, stock_provider=stock_provider)
    total_ms = round((perf_counter() - start) * 1000, 2)
    risk_tier = (
        "auto"
        if result["eligible"] > 0
        else ("hitl" if needs.rx in ("Unknown", "Missing") else "blocked")
    )
    trace = [
        {
            "step": "stock_and_guard_check",
            "ms": total_ms,
            "cost_inr": 0.0,
            "engine": "policy-v2",
            "status": (
                "allow"
                if result["eligible"] > 0
                else ("review" if risk_tier == "hitl" else "block")
            ),
            "summary": f"{len(products)} SKUs checked · {result['eligible']} eligible",
        }
    ]
    return {**result, "risk_tier": risk_tier, "trace": trace, "ms": total_ms}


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
    decision = compare(products, product, data, stock_provider=stock_provider)
    total_ms = round((perf_counter() - start) * 1000, 2)
    trace = [
        {
            "step": "offer_guard_and_recovery",
            "ms": total_ms,
            "cost_inr": 0.0,
            "engine": "policy-v2",
            "status": (
                "allow"
                if decision["status"] == "Eligible"
                else ("review" if decision["status"] == "Manager review" else "block")
            ),
            "summary": f"{decision['status']} · {decision['eligible_alternatives']} alternatives",
        }
    ]
    return {**decision, "trace": trace, "ms": total_ms}


@router.get("/reviews")
def reviews(use_model: bool = False, split: Split | None = None):
    if not PRACTICE:
        raise HTTPException(404, "Practice data required")
    return score_reviews(
        transcripts, options, use_model=use_model, split=split, products=products
    )


@router.post("/reviews/{key}")
def review_transcript(
    key: int,
    expected: ReviewLabel,
    actor: Actor = Depends(optional_or_required_actor),
):
    if not PRACTICE or key not in transcripts:
        raise HTTPException(404, "Practice transcript required")
    for field, values in options.items():
        value = getattr(expected, field)
        if value and value not in values:
            raise HTTPException(422, "Choose a catalog value or leave the field blank.")
    save(transcripts[key], expected, split=expected.split, reviewer=expected.reviewer or actor.user_id)
    audit.log_event("review_save", str(key), actor.user_id, actor.role, "ok")
    return score_reviews(transcripts, options, products=products)


@router.post("/simulate")
def simulate(body: SimulationRequest):
    before = decide(products, body.needs, stock_provider=stock_provider)
    updated_needs = body.needs.model_copy(deep=True)
    if body.budget_override is not None:
        updated_needs.budget = body.budget_override
    if body.max_days_override is not None:
        updated_needs.max_days = body.max_days_override
    if body.rx_override in ("Unknown", "Verified", "Missing", "Not required"):
        updated_needs.rx = body.rx_override
    sim_products = products if body.in_stock_only else [{**p, "stock": max(1, p["stock"] or 1)} for p in products]
    after = decide(sim_products, updated_needs)
    offer_delta = None
    if body.product_id and body.product_id in inventory:
        product = inventory[body.product_id]
        alt_product = product if body.in_stock_only else {**product, "stock": max(1, product["stock"] or 1)}
        offer_before = guard(product, body.needs)
        offer_after = guard(alt_product, updated_needs)
        offer_delta = {
            "product_id": body.product_id,
            "name": product["name"],
            "eta_label": eta_date_label(product["days"]) if product.get("days") else None,
            "before_reasons": offer_before,
            "after_reasons": offer_after,
            "before_status": "Blocked" if offer_before else ("Manager review" if body.discount > 10 else "Eligible"),
            "after_status": "Blocked" if offer_after else ("Manager review" if body.discount > 10 else "Eligible"),
        }
    return {"before": before, "after": after, "updated_needs": updated_needs, "offer_delta": offer_delta}


@router.get("/evaluate/coverage")
def evaluate_coverage(include_benchmark: bool = False):
    from scripts.benchmark import benchmark
    from scripts.evaluate import coverage, scenarios

    report = {
        "source": "Practice catalog" if PRACTICE else "Synthetic demo",
        "policy_version": POLICY_VERSION,
        "unlabelled_coverage": coverage(transcripts.values()),
        "synthetic_checks": scenarios(),
    }
    if include_benchmark:
        report["benchmark_rules"] = benchmark(use_model=False)
    return report
