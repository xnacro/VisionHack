POLICY_VERSION = "policy-v2"


def _norm(value) -> str:
    return str(value or "").strip().casefold()


def guard(product, needs, stock_record=None, max_age_seconds=900):
    reasons = []
    if stock_record is not None:
        if stock_record.is_stale(max_age_seconds):
            reasons.append("Stock data is stale or missing refresh timestamp")
        elif stock_record.available_qty is None or stock_record.available_qty <= 0:
            reasons.append("Out of stock")
        eta_days = stock_record.eta_days
        if needs.max_days is not None and (
            stock_record.is_stale(max_age_seconds) or not eta_days or eta_days > needs.max_days
        ):
            reasons.append("Delivery deadline missed or estimate stale")
    else:
        if not product["stock"]:
            reasons.append("Out of stock")
        if needs.max_days is not None and (
            not product.get("days") or product["days"] > needs.max_days
        ):
            reasons.append("Delivery deadline missed")
    if needs.budget is None or product["price"] is None or product["price"] > needs.budget:
        reasons.append("Outside confirmed budget")
    if not needs.size:
        reasons.append("Size unconfirmed")
    for field in ("size", "color", "shape"):
        prod_norm = _norm(product.get(field))
        if field in needs.excluded:
            excluded_norm = {_norm(v) for v in needs.excluded[field]}
            if not prod_norm or prod_norm in excluded_norm:
                reasons.append(f"Excluded {field} or unknown value")
        wanted = _norm(getattr(needs, field))
        if wanted and prod_norm != wanted:
            reasons.append(field.title() + " mismatch")
    if needs.rx not in ("Verified", "Not required"):
        reasons.append("Prescription status unresolved")
    return reasons


def review(product, offer, stock_record=None, max_age_seconds=900):
    reasons = guard(product, offer.needs, stock_record=stock_record, max_age_seconds=max_age_seconds)
    if reasons:
        status = "Blocked"
        risk_tier = "blocked"
    elif offer.discount > 10:
        status = "Manager review"
        risk_tier = "hitl"
        reasons.append("Discount exceeds the simulated 10% associate limit")
    else:
        status = "Eligible"
        risk_tier = "auto"
    payload = {
        "status": status,
        "risk_tier": risk_tier,
        "reasons": reasons,
        "product": product,
        "policy_version": POLICY_VERSION,
    }
    if stock_record is not None:
        payload["stock_check"] = stock_record.to_dict(max_age_seconds)
    return payload
