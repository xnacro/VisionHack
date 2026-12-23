import re

from ..models.consultation import Needs
from .asr_cleanup import clean_transcript
from .budget import spending_limit

TERMS = {
    "color": {
        "Black": "black|काला|काले|ब्लैक|kala|kaala",
        "Transparent": "transparent|clear(?=\\s+(?:frames?|glasses|rims?))|see[- ]through|ट्रांसपेरेंट",
        "Blue": "blue|नीला|ब्लू",
        "Brown": "brown|ब्राउन|भूरे|भूरा|bhura|bhoora",
        "Red": "red|लाल",
    },
    "shape": {
        "Rectangle": "rectang(?:le|ular)|रेक्टेंगल",
        "Round": "round|गोल|gol",
        "Square": "square|स्क्वायर",
        "Cat Eye": "cat ?eye",
        "Aviator": "aviator",
    },
    "size": {
        "Medium": "medium|मीडियम",
        "Wide": "wide|वाइड",
        "Narrow": "narrow",
        "Extra Wide": "extra wide",
        "Extra Narrow": "extra narrow",
    },
}

# Mask lens-coating terms before frame color extraction so "blue cut lens"
# does NOT falsely filter catalog frames down to Color == Blue.
LENS_COATING_MASK = re.compile(
    r"\bblue\s*[- ]?(?:cut|light|block(?:er|ing)?|shield|filter)(?:\s+(?:lens(?:es)?|glasses|coating))?\b",
    re.IGNORECASE,
)


def extract(text):
    text = clean_transcript(text)
    text = re.sub(r"(?<=\d),(?=\d)", "", text.lower())
    budget, mentions, conflict = spending_limit(text)
    needs = Needs(budget=budget)
    warnings = []
    scan_text = LENS_COATING_MASK.sub(" ", text)
    for key, choices in TERMS.items():
        hits = set()
        denied = set()
        target = scan_text if key == "color" else text
        for value, pattern in sorted(choices.items(), key=lambda kv: -len(kv[0])):
            matches = list(re.finditer(r"(?<!\w)(?:" + pattern + r")(?!\w)", target))
            for match in reversed(matches):
                before, after = target[: match.start()], target[match.end() :]
                if re.search(r"\b(?:no|not|avoid|without|except)\s+$", before) or re.match(
                    r"\s+(?:nahi|नहीं|नही)", after
                ):
                    denied.add(value)
                else:
                    hits.add(value)
                target = before + " " + after
        if denied:
            needs.excluded[key] = sorted(denied)
            hits -= denied
        if denied and not hits:
            warnings.append(f"Confirm {key} before matching. The customer excluded an option.")
        if len(hits) == 1:
            setattr(needs, key, hits.pop())
        elif hits:
            warnings.append(f"Multiple {key} options mentioned. Confirm one.")
    if conflict:
        warnings.append(
            "Confirm the maximum frame price. Several amounts or an invalid value appeared."
        )
    return {"needs": needs, "warnings": warnings, "mentions": mentions}
