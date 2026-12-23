import re
from functools import lru_cache
from importlib.util import find_spec
from threading import Lock

from .language import LOCAL

lock = Lock()
MODEL_CANDIDATES = ("small", "base", "tiny")
DOMAIN_PROMPT = (
    "Indian eyewear store consultation in Hinglish, Hindi, and English. "
    "Common phrases: mujhe chashma chahiye, within 500 ke andar, budget 2500 rupees, "
    "minus 1D power, blue cut lens, anti-glare, office laptop 9 hours, "
    "black brown transparent blue red, rectangle round square aviator, "
    "medium wide narrow, prescription verified, eye test, delivery tomorrow, "
    "within 7 days delivery, 10 percent discount."
)
HALLUCINATION_PHRASES = {
    "thank you for watching",
    "thanks for watching",
    "please subscribe",
    "subtitles by",
}


def _cached_model_name() -> str | None:
    if not LOCAL or not find_spec("faster_whisper"):
        return None
    from huggingface_hub import try_to_load_from_cache

    for name in MODEL_CANDIDATES:
        repo = f"Systran/faster-whisper-{name}"
        if isinstance(try_to_load_from_cache(repo, "model.bin"), str):
            return name
    return None


@lru_cache
def active_model() -> str | None:
    return _cached_model_name()


@lru_cache
def ready():
    return active_model() is not None


@lru_cache
def recognizer():
    from faster_whisper import WhisperModel

    model_name = active_model() or "tiny"
    return WhisperModel(model_name, device="cpu", compute_type="int8", local_files_only=True)


def _strip_repetition_loops(text: str) -> str:
    """Collapse repeated n-gram hallucination loops emitted by small Whisper models."""
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        return ""
    if cleaned.lower().rstrip(".!") in HALLUCINATION_PHRASES:
        return ""
    # Collapse consecutive identical clauses (e.g. "phrase, phrase, phrase.")
    clauses = [c.strip() for c in re.split(r"[,;।.?!]+", cleaned) if c.strip()]
    if len(clauses) >= 3:
        unique_lower = {c.lower() for c in clauses}
        if len(unique_lower) == 1:
            return ""
        deduped = []
        for clause in clauses:
            if not deduped or deduped[-1].lower() != clause.lower():
                deduped.append(clause)
        if len(deduped) < len(clauses):
            cleaned = ", ".join(deduped)
    # Collapse repeated 2-5 word consecutive spans
    for n in (5, 4, 3, 2):
        pattern = rf"\b((?:\w+\s+){{{n - 1}}}\w+)(?:[\s,]+\1\b){{2,}}"
        cleaned = re.sub(pattern, r"\1", cleaned, flags=re.IGNORECASE)
    return cleaned.strip()


def transcribe(audio, language):
    import numpy as np

    samples = np.frombuffer(audio, dtype="<f4").copy()
    if samples.size == 0 or not np.isfinite(samples).all() or np.max(np.abs(samples)) > 1.5:
        raise ValueError("Invalid audio samples")
    peak = float(np.max(np.abs(samples)))
    if peak < 0.008:
        return ""
    # Gently normalize quiet laptop microphones before decoding.
    if peak < 0.35:
        samples = np.clip(samples * (0.5 / peak), -1.0, 1.0)
    with lock:
        parts, _ = recognizer().transcribe(
            samples,
            language=language,
            beam_size=5,
            temperature=0.0,
            repetition_penalty=1.25,
            no_repeat_ngram_size=3,
            vad_filter=True,
            no_speech_threshold=0.55,
            log_prob_threshold=-1.0,
            compression_ratio_threshold=2.0,
            condition_on_previous_text=False,
            initial_prompt=DOMAIN_PROMPT,
            vad_parameters={"min_silence_duration_ms": 500, "speech_pad_ms": 250},
        )
        raw = " ".join(
            p.text.strip()
            for p in parts
            if p.text.strip() and getattr(p, "no_speech_prob", 0.0) < 0.65
        ).strip()
    from .asr_cleanup import clean_transcript

    return clean_transcript(_strip_repetition_loops(raw))
