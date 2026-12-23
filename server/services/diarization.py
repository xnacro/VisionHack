from dataclasses import dataclass
from typing import Literal, Protocol

SpeakerLabel = Literal["Customer", "Associate", "Uncertain"]


@dataclass(frozen=True)
class SpeakerSegment:
    start_s: float
    end_s: float
    text: str
    speaker: SpeakerLabel
    confidence: float = 0.0
    is_quote: bool = False


class SpeakerSegmenter(Protocol):
    def segment(self, segments: list[SpeakerSegment]) -> list[SpeakerSegment]: ...


class ManualFallbackSegmenter:
    """Keeps low-confidence or unattributed turns on manual switch.

    Never promotes an uncertain turn to Customer so staff price quotes cannot
    silently overwrite a customer's budget limit.
    """

    def __init__(self, min_confidence: float = 0.85):
        self.min_confidence = min_confidence

    def segment(self, segments: list[SpeakerSegment]) -> list[SpeakerSegment]:
        out: list[SpeakerSegment] = []
        for seg in segments:
            speaker: SpeakerLabel = (
                seg.speaker if seg.confidence >= self.min_confidence else "Uncertain"
            )
            out.append(
                SpeakerSegment(
                    start_s=seg.start_s,
                    end_s=seg.end_s,
                    text=seg.text,
                    speaker=speaker,
                    confidence=seg.confidence,
                    is_quote=seg.is_quote,
                )
            )
        return out


def safe_turn_speaker(segment: SpeakerSegment, manual_speaker: str = "Associate") -> str:
    """Route uncertain turns to manual choice (defaulting safe non-budget role if unset)."""
    if segment.speaker in ("Customer", "Associate"):
        return segment.speaker
    return manual_speaker if manual_speaker in ("Customer", "Associate") else "Associate"


def evaluate_diarization(
    gold: list[SpeakerSegment], predicted: list[SpeakerSegment]
) -> dict:
    total = len(gold)
    if total == 0:
        return {
            "total_turns": 0,
            "attribution_errors": 0,
            "uncertain_turns": 0,
            "error_rate": None,
            "quote_overwrite_errors": 0,
        }
    errors = 0
    uncertain = 0
    quote_overwrites = 0
    for idx, truth in enumerate(gold):
        pred = predicted[idx] if idx < len(predicted) else None
        if pred is None or pred.speaker != truth.speaker:
            errors += 1
        if pred is not None and pred.speaker == "Uncertain":
            uncertain += 1
        if (
            truth.is_quote
            and truth.speaker == "Associate"
            and pred is not None
            and pred.speaker == "Customer"
        ):
            quote_overwrites += 1
    return {
        "total_turns": total,
        "attribution_errors": errors,
        "uncertain_turns": uncertain,
        "error_rate": round(errors / total, 4),
        "quote_overwrite_errors": quote_overwrites,
    }
