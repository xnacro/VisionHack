from time import perf_counter

from ..models.consultation import Turn
from .language import interpret
from .promises import check_promises, delivery_limit


def update(turn: Turn, options):
    start = perf_counter()
    previous = turn.previous
    customer = turn.speaker != "Associate"
    analysis = interpret(turn.text, options, customer and turn.use_model)
    proposed = analysis.pop("needs")
    needs = previous.model_copy(deep=True)
    changes = []
    if customer:
        for field, values in proposed.excluded.items():
            needs.excluded[field] = sorted(set(needs.excluded.get(field, [])) | set(values))
        proposed.max_days = delivery_limit(turn.text)
        for field in ("budget", "shape", "color", "size", "max_days"):
            value = getattr(proposed, field)
            conflict = any(
                field in message or (field == "budget" and "amounts" in message)
                for message in analysis["warnings"]
            )
            if conflict:
                value = None if field == "budget" else ""
            elif not value:
                continue
            if value and value in needs.excluded.get(field, []):
                needs.excluded[field].remove(value)
                if not needs.excluded[field]:
                    del needs.excluded[field]
            before = getattr(previous, field)
            if value != before:
                changes.append({"field": field, "before": before, "after": value})
                setattr(needs, field, value)
    else:
        analysis["warnings"] = check_promises(turn.text, previous)
    return {
        **analysis,
        "needs": needs,
        "changes": changes,
        "elapsed_ms": round((perf_counter() - start) * 1000, 2),
    }
