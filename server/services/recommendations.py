from .guards import guard


def decide(products, needs):
    checked = [(p, guard(p, needs)) for p in products]
    allowed = [p for p, reasons in checked if not reasons]
    allowed.sort(key=lambda p: (p["price"], p["name"]))
    if needs.rx == "Missing":
        action = "Offer an eye test before proceeding"
    elif needs.rx == "Unknown":
        action = "Confirm whether a prescription is required"
    elif needs.budget is None:
        action = "Ask for the maximum frame price"
    elif not needs.size:
        action = "Confirm the customer’s frame size"
    elif not allowed:
        action = "Ask which preference the customer can change"
    else:
        action = "Show the best available frame matches"
    return {
        "action": action,
        "matches": allowed[:3],
        "eligible": len(allowed),
        "checks": {
            reason: sum(reason in reasons for _, reasons in checked)
            for reason in sorted({r for _, reasons in checked for r in reasons})
        },
    }
