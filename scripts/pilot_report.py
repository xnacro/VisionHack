"""Compare de-identified unaided vs assisted store pilot session logs."""

import argparse
import json
from math import ceil
from pathlib import Path
from statistics import median


def summarize(sessions: list[dict]) -> dict:
    n = len(sessions)
    if n == 0:
        return {
            "sessions": 0,
            "invalid_promises": 0,
            "invalid_promises_per_100": None,
            "corrections": 0,
            "corrections_per_100": None,
            "unnecessary_interruptions": 0,
            "shortlist_time_median_s": None,
            "shortlist_time_p95_s": None,
        }
    invalid = sum(int(s.get("invalid_promises", 0)) for s in sessions)
    corrections = sum(int(s.get("corrections", 0)) for s in sessions)
    interruptions = sum(int(s.get("unnecessary_interruptions", 0)) for s in sessions)
    times = sorted(
        float(s["seconds_to_valid_shortlist"])
        for s in sessions
        if s.get("seconds_to_valid_shortlist") is not None
    )
    return {
        "sessions": n,
        "invalid_promises": invalid,
        "invalid_promises_per_100": round(invalid * 100 / n, 1),
        "corrections": corrections,
        "corrections_per_100": round(corrections * 100 / n, 1),
        "unnecessary_interruptions": interruptions,
        "shortlist_time_median_s": round(median(times), 2) if times else None,
        "shortlist_time_p95_s": round(times[ceil(0.95 * len(times)) - 1], 2) if times else None,
    }


def compare_pilots(unaided_sessions: list[dict], assisted_sessions: list[dict]) -> dict:
    u = summarize(unaided_sessions)
    a = summarize(assisted_sessions)

    def delta(key: str):
        if u[key] is None or a[key] is None:
            return None
        return round(a[key] - u[key], 2)

    return {
        "unaided": u,
        "assisted": a,
        "observed_delta_assisted_minus_unaided": {
            "invalid_promises_per_100": delta("invalid_promises_per_100"),
            "corrections_per_100": delta("corrections_per_100"),
            "shortlist_time_median_s": delta("shortlist_time_median_s"),
            "unnecessary_interruptions": delta("unnecessary_interruptions"),
        },
        "caveat": (
            "Observed comparison from the supplied pilot logs only. "
            "Do not extrapolate projected savings beyond the tested sample size and scenarios."
        ),
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--unaided", type=Path, required=True)
    cli.add_argument("--assisted", type=Path, required=True)
    args = cli.parse_args()
    u_data = json.loads(args.unaided.read_text(encoding="utf-8"))
    a_data = json.loads(args.assisted.read_text(encoding="utf-8"))
    print(json.dumps(compare_pilots(u_data, a_data), indent=2))
