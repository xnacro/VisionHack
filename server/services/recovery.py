from .guards import guard, review
from .promises import eta_date_label


def _lookup_stock(stock_provider, products, store_id):
    if not stock_provider:
        return {}
    skus = [p["id"] for p in products]
    if hasattr(stock_provider, "get_map"):
        return stock_provider.get_map(skus, store_id)
    return {sku: rec for sku in skus if (rec := stock_provider.get(sku, store_id)) is not None}


def compare(products, proposed, offer, stock_provider=None, max_age_seconds=900):
    store_id = getattr(offer, "store_id", "default")
    stock_map = _lookup_stock(stock_provider, products, store_id)
    proposed_stock = stock_map.get(proposed["id"]) if stock_provider else None
    result = review(proposed, offer, stock_record=proposed_stock, max_age_seconds=max_age_seconds)
    eligible = []
    for candidate in products:
        if candidate["id"] == proposed["id"]:
            continue
        candidate_stock = stock_map.get(candidate["id"]) if stock_provider else None
        if not guard(
            candidate, offer.needs, stock_record=candidate_stock, max_age_seconds=max_age_seconds
        ):
            eta = (
                candidate_stock.eta_days
                if candidate_stock is not None and candidate_stock.eta_days is not None
                else candidate["days"]
            )
            qty = (
                candidate_stock.available_qty
                if candidate_stock is not None and candidate_stock.available_qty is not None
                else candidate["stock"]
            )
            eligible.append({**candidate, "days": eta, "stock": qty})

    proposed_days = (
        proposed_stock.eta_days
        if proposed_stock is not None and proposed_stock.eta_days is not None
        else proposed["days"]
    )

    def rank(item):
        mismatch = sum(item[field] != proposed[field] for field in ("size", "shape", "color"))
        return mismatch, item["days"], item["price"], item["id"]

    alternatives = []
    for item in sorted(eligible, key=rank)[:3]:
        alternatives.append(
            {
                "product": item,
                "difference": proposed["price"] - item["price"]
                if proposed["price"] is not None
                else None,
                "earlier": proposed_days - item["days"],
                "same": [k for k in ("size", "shape", "color") if item[k] and item[k] == proposed[k]],
            }
        )
    return {
        **result,
        "proposed_eta_label": eta_date_label(proposed_days) if proposed_days else None,
        "alternatives": [
            {
                **alt,
                "eta_label": eta_date_label(alt["product"]["days"])
                if alt["product"].get("days")
                else None,
            }
            for alt in alternatives
        ],
        "eligible_alternatives": len(eligible),
    }
