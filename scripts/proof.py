"""Generate a non-PII reproducible verification proof report."""

import argparse
import json
import platform
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

from scripts.benchmark import benchmark
from scripts.evaluate import coverage, scenarios
from server.repositories.catalog import PRACTICE, load
from server.services.guards import POLICY_VERSION
from server.services.language import MODEL, available
from server.services.speech import ready


def _git_info() -> dict:
    try:
        sha = subprocess.check_output(
            ["git", "rev-parse", "HEAD"], text=True, stderr=subprocess.DEVNULL
        ).strip()
        dirty = bool(
            subprocess.check_output(
                ["git", "status", "--short"], text=True, stderr=subprocess.DEVNULL
            ).strip()
        )
        return {"commit": sha, "dirty": dirty}
    except (OSError, subprocess.SubprocessError):
        return {"commit": None, "dirty": None}


def build_proof(include_model: bool = False) -> dict:
    transcripts, products = load()
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "policy_version": POLICY_VERSION,
        "git": _git_info(),
        "environment": {
            "python": sys.version.split()[0],
            "platform": platform.platform(),
            "ollama_model": MODEL if available() else None,
            "whisper_ready": ready(),
        },
        "dataset": {
            "mode": "local practice set" if PRACTICE else "synthetic demo",
            "transcript_count": len(transcripts),
            "product_count": len(products),
        },
        "evaluate": {
            "unlabelled_coverage": coverage(transcripts.values()),
            "synthetic_checks": scenarios(),
        },
        "benchmark_rules": benchmark(use_model=False),
    }
    if include_model:
        report["benchmark_model"] = benchmark(use_model=True)
    return report


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--model", action="store_true", help="Include optional local Qwen benchmark.")
    cli.add_argument("--out", type=Path, help="Optional JSON output path.")
    args = cli.parse_args()
    proof = build_proof(include_model=args.model)
    rendered = json.dumps(proof, ensure_ascii=False, indent=2)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(rendered + "\n", encoding="utf-8")
    print(rendered)
