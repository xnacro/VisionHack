from math import ceil
from statistics import median

from ..models.consultation import Turn
from ..repositories.reviews import FIELDS, key_for, read
from .context import update
from .guards import guard
from .recommendations import decide


def _rate(numerator: int, denominator: int):
    return round(numerator / denominator, 4) if denominator else None


def score_reviews(
    transcripts,
    options,
    use_model: bool = False,
    split: str | None = None,
    products: list[dict] | None = None,
):
    labels = read()
    inventory = {p["id"]: p for p in (products or [])}
    results = []
    field_stats = {
        f: {"correct": 0, "total": 0, "hallucinations": 0, "omissions": 0} for f in FIELDS
    }
    action_correct = action_total = 0
    missed_invalid = invalid_attempts = 0
    false_blocks = valid_attempts = 0
    fallback_count = 0
    times = []
    by_split = {"dev": 0, "val": 0, "final": 0}

    for key, text in transcripts.items():
        expected = labels.get(key_for(text))
        if expected is None:
            continue
        item_split = expected.get("split", "dev")
        by_split[item_split] = by_split.get(item_split, 0) + 1
        if split and item_split != split:
            continue

        analysis = update(Turn(text=text, speaker="Transcript", use_model=use_model), options)
        actual = analysis["needs"]
        times.append(analysis["elapsed_ms"])
        if use_model and analysis["engine"] == "Rules":
            fallback_count += 1

        errors = []
        hallucinations = []
        omissions = []
        for field in FIELDS:
            exp_val = expected[field]
            act_val = getattr(actual, field)
            field_stats[field]["total"] += 1
            if exp_val == act_val:
                field_stats[field]["correct"] += 1
            else:
                errors.append(field)
                if not exp_val and act_val:
                    field_stats[field]["hallucinations"] += 1
                    hallucinations.append(field)
                elif exp_val and not act_val:
                    field_stats[field]["omissions"] += 1
                    omissions.append(field)

        # Compare excluded constraints when explicitly annotated.
        # Note: exp_rx conditions next-action/offer evaluation below because
        # extraction intentionally never verifies prescriptions from text alone.
        exp_rx = expected.get("rx")
        exp_excluded = expected.get("excluded") or {}
        if exp_excluded and exp_excluded != actual.excluded:
            errors.append("excluded")

        # Next-action accuracy (only on cases with acceptable_actions labels)
        acceptable = expected.get("acceptable_actions") or []
        disallowed = expected.get("disallowed_offers") or []
        predicted_action = None
        next_action_ok = None
        disallowed_missed = 0
        false_block = False

        if acceptable or disallowed:
            decision_needs = actual.model_copy(update={"rx": exp_rx}) if exp_rx else actual
            decision = decide(products or [], decision_needs)
            predicted_action = decision["action"]

        if acceptable:
            action_total += 1
            next_action_ok = predicted_action in acceptable
            action_correct += int(next_action_ok)
            expects_matches = "Show the best available frame matches" in acceptable
            expects_block = any(
                a in ("Block offer", "Ask which preference the customer can change")
                for a in acceptable
            )
            if expects_matches:
                valid_attempts += 1
                if predicted_action != "Show the best available frame matches":
                    false_blocks += 1
                    false_block = True
            elif expects_block:
                invalid_attempts += 1
                if predicted_action == "Show the best available frame matches":
                    missed_invalid += 1
                    disallowed_missed += 1

        # Explicit disallowed_offers check against the catalog guard
        if disallowed and inventory:
            guard_needs = actual.model_copy(update={"rx": exp_rx}) if exp_rx else actual
            for sku in disallowed:
                product = inventory.get(sku)
                if not product:
                    continue
                invalid_attempts += 1
                if not guard(product, guard_needs):
                    missed_invalid += 1
                    disallowed_missed += 1

        results.append(
            {
                "id": key,
                "split": item_split,
                "differences": errors,
                "hallucinations": hallucinations,
                "omissions": omissions,
                "predicted_action": predicted_action,
                "next_action_ok": next_action_ok,
                "disallowed_missed": disallowed_missed,
                "false_block": false_block,
                "engine": analysis["engine"],
                "elapsed_ms": analysis["elapsed_ms"],
                "label": expected,
            }
        )

    for stats in field_stats.values():
        stats["rate"] = _rate(stats["correct"], stats["total"])

    sorted_times = sorted(times)
    latency = {
        "median_ms": round(median(sorted_times), 2) if sorted_times else None,
        "p95_ms": round(sorted_times[ceil(0.95 * len(sorted_times)) - 1], 2) if sorted_times else None,
        "total_ms": round(sum(sorted_times), 2),
        "fallback_count": fallback_count,
    }

    return {
        "count": len(results),
        "matched": sum(not r["differences"] for r in results),
        "split_filter": split,
        "by_split": by_split,
        "use_model": use_model,
        "field_accuracy": field_stats,
        "next_action_accuracy": {
            "correct": action_correct,
            "total": action_total,
            "rate": _rate(action_correct, action_total),
        },
        "missed_invalid_actions": {
            "missed": missed_invalid,
            "total": invalid_attempts,
            "rate": _rate(missed_invalid, invalid_attempts),
        },
        "false_blocks": {
            "blocked": false_blocks,
            "total": valid_attempts,
            "rate": _rate(false_blocks, valid_attempts),
        },
        "latency": latency,
        "results": results,
    }
