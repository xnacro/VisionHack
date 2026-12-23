from .guards import guard


def _lookup_stock(stock_provider, products, store_id="default"):
    if not stock_provider:
        return {}
    skus = [p["id"] for p in products if p.get("id")]
    if hasattr(stock_provider, "get_map"):
        return stock_provider.get_map(skus, store_id)
    return {sku: rec for sku in skus if (rec := stock_provider.get(sku, store_id)) is not None}


def decide(products, needs, stock_provider=None, store_id="default", max_age_seconds=900):
    stock_map = _lookup_stock(stock_provider, products, store_id) if stock_provider else {}
    checked = []
    allowed = []
    for p in products:
        rec = stock_map.get(p.get("id")) if stock_provider else None
        reasons = guard(p, needs, stock_record=rec, max_age_seconds=max_age_seconds)
        checked.append((p, reasons))
        if not reasons:
            if rec is not None:
                allowed.append(
                    {
                        **p,
                        "stock": rec.available_qty if rec.available_qty is not None else p.get("stock", 0),
                        "days": rec.eta_days if rec.eta_days is not None else p.get("days"),
                    }
                )
            else:
                allowed.append(p)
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
