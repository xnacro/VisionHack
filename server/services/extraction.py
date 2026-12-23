import re

from ..models.consultation import Needs
from .budget import spending_limit

TERMS = {
    "color": {"Black": "black|काला|काले|ब्लैक|kala|kaala", "Transparent": "transparent|clear|ट्रांसपेरेंट", "Blue":"blue|नीला|ब्लू", "Brown":"brown|ब्राउन", "Red":"red|लाल"},
    "shape": {"Rectangle":"rectang(?:le|ular)|रेक्टेंगल", "Round":"round|गोल|gol", "Square":"square|स्क्वायर", "Cat Eye":"cat ?eye", "Aviator":"aviator"},
    "size": {"Medium":"medium|मीडियम", "Wide":"wide|वाइड", "Narrow":"narrow", "Extra Wide":"extra wide", "Extra Narrow":"extra narrow"}
}


def extract(text):
    text = re.sub(r"(?<=\d),(?=\d)", "", text.lower())
    budget, mentions, conflict = spending_limit(text)
    needs = Needs(budget=budget)
    warnings = []
    for key, choices in TERMS.items():
        hits = set()
        for value, pattern in sorted(choices.items(), key=lambda kv: -len(kv[0])):
            text, count = re.subn(r"(?<!\w)(?:" + pattern + r")(?!\w)", " ", text)
            if count:
                hits.add(value)
        if len(hits) == 1:
            setattr(needs, key, hits.pop())
        elif hits:
            warnings.append(f"Multiple {key} options mentioned. Confirm one.")
    if conflict:
        warnings.append("Confirm the maximum frame price. Several amounts or an invalid value appeared.")
    return {"needs": needs, "warnings": warnings, "mentions": mentions}
