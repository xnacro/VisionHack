from time import perf_counter

from ..models.consultation import Turn
from .language import interpret
from .promises import delivery_limit, eta_date_label, inspect_promises
from .signals import extract_context, next_question


def update(turn: Turn, options):
    start = perf_counter()
    previous = turn.previous
    customer = turn.speaker != "Associate"
    analysis = interpret(turn.text, options, customer and turn.use_model)
    proposed = analysis.pop("needs")
    needs = previous.model_copy(deep=True)
    changes = []
    mistakes = []
    extracted_context = extract_context(turn.text) if customer else {"purpose": "", "screen_hours": None, "product_type": ""}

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
        alerts, mistakes = inspect_promises(turn.text, previous)
        analysis["warnings"] = alerts

    return {
        **analysis,
        "needs": needs,
        "changes": changes,
        "mistakes": mistakes,
        "context": extracted_context,
        "suggested_question": next_question(needs, extracted_context),
        "delivery_eta_label": eta_date_label(needs.max_days) if needs.max_days else None,
        "elapsed_ms": round((perf_counter() - start) * 1000, 2),
    }
