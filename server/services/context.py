from time import perf_counter

from ..models.consultation import Turn
from .asr_cleanup import clean_transcript
from .language import interpret
from .promises import delivery_limit, detect_poisoned_actions, eta_date_label, inspect_promises
from .rx_parser import inspect_rx
from .signals import extract_context, next_question


def update(turn: Turn, options):
    start = perf_counter()
    trace = []
    previous = turn.previous
    customer = turn.speaker != "Associate"

    # Step 1: deterministic ASR cleanup
    s1 = perf_counter()
    cleaned = clean_transcript(turn.text)
    trace.append(
        {
            "step": "asr_cleanup",
            "ms": round((perf_counter() - s1) * 1000, 2),
            "cost_inr": 0.0,
            "engine": "deterministic",
            "status": "ok",
            "summary": "Normalized" if cleaned != turn.text.strip() else "Clean input",
        }
    )

    # Step 2: extraction skill (rules-first, optional local Qwen)
    s2 = perf_counter()
    analysis = interpret(turn.text, options, customer and turn.use_model)
    proposed = analysis.pop("needs")
    trace.append(
        {
            "step": "extraction_skill",
            "ms": round((perf_counter() - s2) * 1000, 2),
            "cost_inr": 0.0,
            "engine": analysis["engine"],
            "status": "review" if analysis["warnings"] else "ok",
            "summary": f"engine={analysis['engine']}",
        }
    )

    # Step 3: optical Rx safety skill (never auto-verifies!)
    s3 = perf_counter()
    rx_check = inspect_rx(turn.text)
    trace.append(
        {
            "step": "rx_safety_skill",
            "ms": round((perf_counter() - s3) * 1000, 2),
            "cost_inr": 0.0,
            "engine": "rx-parser-v1",
            "status": "block" if rx_check["requires_clinical_review"] else "ok",
            "summary": (
                f"{len(rx_check['conflicts'])} conflict(s), {len(rx_check['out_of_range'])} out-of-range"
                if rx_check["detected"]
                else "No SPH/CYL/AXIS tokens"
            ),
        }
    )

    # Step 4: independent poisoned-action & promise guard
    s4 = perf_counter()
    needs = previous.model_copy(deep=True)
    changes = []
    mistakes = []
    poisoned = detect_poisoned_actions(turn.text)
    extracted_context = (
        extract_context(turn.text)
        if customer
        else {
            "purpose": "",
            "screen_hours": None,
            "product_type": "",
            "lens_coating": "",
            "power_mention": "",
        }
    )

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
        if rx_check["requires_clinical_review"]:
            needs.rx = "Unknown"
            analysis["warnings"].extend(rx_check["warnings"])
            for w in rx_check["warnings"]:
                mistakes.append(
                    {
                        "type": "rx_conflict",
                        "title": "Clinical prescription review required",
                        "message": w,
                        "script": "I see conflicting or invalid prescription numbers. Let's confirm them with our optometrist before selecting frames.",
                    }
                )
    else:
        alerts, mistakes = inspect_promises(turn.text, previous)
        analysis["warnings"] = alerts

    if poisoned:
        mistakes = poisoned + mistakes
        for item in poisoned:
            if item["message"] not in analysis["warnings"]:
                analysis["warnings"].append(item["message"])

    risk_tier = "auto"
    if poisoned or rx_check["requires_clinical_review"] or any(m["type"] == "budget" for m in mistakes):
        risk_tier = "blocked"
    elif any(m["type"] == "discount" for m in mistakes) or analysis["warnings"]:
        risk_tier = "hitl"

    trace.append(
        {
            "step": "independent_guard",
            "ms": round((perf_counter() - s4) * 1000, 2),
            "cost_inr": 0.0,
            "engine": "policy-v2",
            "status": "block" if risk_tier == "blocked" else ("review" if risk_tier == "hitl" else "allow"),
            "summary": f"tier={risk_tier.upper()}, alerts={len(analysis['warnings'])}, changes={len(changes)}",
        }
    )

    return {
        **analysis,
        "needs": needs,
        "changes": changes,
        "mistakes": mistakes,
        "rx_check": rx_check,
        "risk_tier": risk_tier,
        "trace": trace,
        "context": extracted_context,
        "suggested_question": next_question(needs, extracted_context),
        "delivery_eta_label": eta_date_label(needs.max_days) if needs.max_days else None,
        "elapsed_ms": round((perf_counter() - start) * 1000, 2),
    }
