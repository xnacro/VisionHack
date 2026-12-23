from functools import lru_cache
from importlib.util import find_spec
from threading import Lock

from .language import LOCAL

lock = Lock()


@lru_cache
def ready():
    if not LOCAL or not find_spec("faster_whisper"):
        return False
    from huggingface_hub import try_to_load_from_cache

    return isinstance(try_to_load_from_cache("Systran/faster-whisper-tiny", "model.bin"), str)


@lru_cache
def recognizer():
    from faster_whisper import WhisperModel

    return WhisperModel("tiny", device="cpu", compute_type="int8", local_files_only=True)


def transcribe(audio, language):
    import numpy as np

    samples = np.frombuffer(audio, dtype="<f4")
    if not np.isfinite(samples).all() or np.max(np.abs(samples)) > 1.1:
        raise ValueError("Invalid audio samples")
    if np.max(np.abs(samples)) < 0.005:
        return ""
    with lock:
        parts, _ = recognizer().transcribe(
            samples,
            language=language,
            beam_size=3,
            vad_filter=True,
            condition_on_previous_text=False,
            vad_parameters={"min_silence_duration_ms": 450},
        )
        return " ".join(p.text.strip() for p in parts).strip()
