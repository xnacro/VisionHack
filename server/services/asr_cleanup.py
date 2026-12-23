import re

# High-precision, conservative corrections for common Indian-English / Hinglish
# eyewear ASR mis-hearings (Wispr Flow-style domain cleanup without inventing facts).
CORRECTIONS = [
    (r"\b(?:katri\s*lance|katrilance|cat\s*re\s*lance|cut\s*lance|cut\s*lense?)\b", "cut lens"),
    (r"\bblue\s+cat\s+(?:lens|lance|lense)\b", "blue cut lens"),
    (r"\bblu\s+cut\b", "blue cut"),
    (r"\bchaa?hiye\b", "chahiye"),
    (r"\b(\d{1,2})\s+dekh(?=\s+(?:karne|me|mein|tak|deliver|delivery|ke\b|$))", r"\1 days"),
    (r"\b(\d{1,2})\s+de\b(?=\s+(?:me|mein|deliver|delivery|ke\b))", r"\1 days"),
    (r"\bdekh\s+karne\s+deliver\b", "days delivery"),
    (r"\bminus\s+(\d)\s*d\b", r"minus \1D"),
    (r"\b(\d+)\s+rupaye?\b", r"₹\1"),
    (r"\b(\d+)\s+rupiye\b", r"₹\1"),
    (r"\brec\s*tangular\b", "rectangular"),
    (r"\btrans\s*parent\b", "transparent"),
]

FILLER_START = re.compile(r"^(?:uh+|um+|er+|ah+)\s+", re.IGNORECASE)


def clean_transcript(text: str) -> str:
    """Normalize speech-to-text noise while preserving the speaker's actual intent."""
    if not text:
        return ""
    cleaned = re.sub(r"\s+", " ", text).strip()
    cleaned = FILLER_START.sub("", cleaned)
    for pattern, replacement in CORRECTIONS:
        cleaned = re.sub(pattern, replacement, cleaned, flags=re.IGNORECASE)
    # Collapse immediate accidental word stutters ("black black" -> "black"), keeping digits intact.
    cleaned = re.sub(r"\b([a-zA-Z]{2,})\s+\1\b", r"\1", cleaned, flags=re.IGNORECASE)
    return re.sub(r"\s+", " ", cleaned).strip()
