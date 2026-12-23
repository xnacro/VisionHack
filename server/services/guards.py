def guard(product, needs):
    reasons = []
    if not product["stock"]:
        reasons.append("Out of stock")
    if needs.budget is None or product["price"] is None or product["price"] > needs.budget:
        reasons.append("Outside confirmed budget")
    if needs.max_days is not None and (not product.get("days") or product["days"] > needs.max_days):
        reasons.append("Delivery deadline missed")
    if not needs.size:
        reasons.append("Size unconfirmed")
    for field in ("size", "color", "shape"):
        if field in needs.excluded and (
            not product[field] or product[field] in needs.excluded[field]
        ):
            reasons.append(f"Excluded {field} or unknown value")
        if getattr(needs, field) and product[field] != getattr(needs, field):
            reasons.append(field.title() + " mismatch")
    if needs.rx not in ("Verified", "Not required"):
        reasons.append("Prescription status unresolved")
    return reasons


def review(product, offer):
    reasons = guard(product, offer.needs)
    if reasons:
        status = "Blocked"
    elif offer.discount > 10:
        status = "Manager review"
        reasons.append("Discount exceeds the simulated 10% associate limit")
    else:
        status = "Eligible"
    return {"status": status, "reasons": reasons, "product": product}
