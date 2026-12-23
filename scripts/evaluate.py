"""Run from the project root with python -m scripts.evaluate."""
import json
from time import perf_counter

from server.repositories.catalog import PRACTICE, load
from server.services.extraction import extract
from server.services.recommendations import decide


def coverage(transcripts):
    fields = dict.fromkeys(("budget", "color", "shape", "size"), 0)
    mentions = warnings = 0
    start = perf_counter()
    for text in transcripts:
        result = extract(text)
        for field in fields:
            fields[field] += int(bool(getattr(result["needs"], field)))
        mentions += int(bool(result["mentions"]))
        warnings += int(bool(result["warnings"]))
    return {
        "conversations": len(transcripts),
        "suggestions_by_field": fields,
        "with_price_mentions": mentions,
        "with_warnings": warnings,
        "total_extraction_ms": round((perf_counter() - start) * 1000, 2),
        "external_model_calls": 0,
    }


def scenarios():
    frame = dict(name="Example", color="Black", size="Medium", shape="Rectangle",
                 price=2000, stock=True)
    request = "Black rectangular medium budget दो हजार"
    cases = [
        ("exact limit", request, "Verified", {}, "Show", 1),
        ("unconfirmed status", request, "Unknown", {}, "Confirm", 0),
        ("missing prescription", request, "Missing", {}, "Offer", 0),
        ("stock unavailable", request, "Verified", {"stock": False}, "Ask which", 0),
        ("too expensive", request, "Verified", {"price": 2001}, "Ask which", 0),
        ("wrong size", request, "Verified", {"size": "Wide"}, "Ask which", 0),
        ("quote only", "Medium frame ₹2000", "Verified", {}, "Ask for", 0),
        ("conflict", request + " max 3000", "Verified", {}, "Ask for", 0),
    ]
    checks = {}
    for label, text, status, changes, action, expected in cases:
        needs = extract(text)["needs"]
        needs.rx = status
        result = decide([{**frame, **changes}], needs)
        checks[label] = (result["action"].startswith(action)
                         and result["eligible"] == len(result["matches"]) == expected)
    return checks


if __name__ == "__main__":
    transcripts, _ = load()
    checks = scenarios()
    print(json.dumps({
        "source": "local practice set" if PRACTICE else "synthetic demo",
        "unlabelled_coverage": coverage(transcripts.values()),
        "synthetic_checks": checks,
    }, indent=2))
    raise SystemExit(0 if all(checks.values()) else 1)
