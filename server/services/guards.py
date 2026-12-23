def guard(product, needs):
    reasons = []
    if not product["stock"]:
        reasons.append("Out of stock")
    if needs.budget is None or product["price"] is None or product["price"] > needs.budget:
        reasons.append("Outside confirmed budget")
    if not needs.size:
        reasons.append("Size unconfirmed")
    for field in ("size", "color", "shape"):
        if getattr(needs, field) and product[field] != getattr(needs, field):
            reasons.append(field.title() + " mismatch")
    if needs.rx not in ("Verified", "Not required"):
        reasons.append("Prescription status unresolved")
    return reasons
