from .guards import guard, review


def compare(products, proposed, offer):
    result = review(proposed, offer)
    eligible = []
    for candidate in products:
        if candidate["id"] != proposed["id"] and not guard(candidate, offer.needs):
            eligible.append(candidate)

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
                "earlier": proposed["days"] - item["days"],
                "same": [
                    k for k in ("size", "shape", "color") if item[k] and item[k] == proposed[k]
                ],
            }
        )
    return {**result, "alternatives": alternatives, "eligible_alternatives": len(eligible)}
