from time import perf_counter

from ..models.consultation import Turn
from .language import interpret


def update(turn: Turn, options):
    start = perf_counter()
    previous = turn.previous
    customer = turn.speaker != "Associate"
    analysis = interpret(turn.text, options, customer and turn.use_model)
    proposed = analysis.pop("needs")
    needs = previous.model_copy()
    changes = []
    if customer:
        for field in ("budget", "shape", "color", "size"):
            value = getattr(proposed, field)
            conflict = any(
                field in message or (field == "budget" and "amounts" in message)
                for message in analysis["warnings"]
            )
            if conflict:
                value = None if field == "budget" else ""
            elif not value:
                continue
            before = getattr(previous, field)
            if value != before:
                changes.append({"field": field, "before": before, "after": value})
                setattr(needs, field, value)
    else:
        analysis["warnings"] = ["Associate statement recorded. Customer preferences unchanged."]
    return {
        **analysis, "needs": needs, "changes": changes,
        "elapsed_ms": round((perf_counter() - start) * 1000, 2),
    }
