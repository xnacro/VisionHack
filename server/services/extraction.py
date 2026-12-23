import re

from ..models.consultation import Needs

TERMS = {
    "color": {"Black": "black|काला|काले|ब्लैक|kala|kaala", "Transparent": "transparent|clear|ट्रांसपेरेंट", "Blue":"blue|नीला|ब्लू", "Brown":"brown|ब्राउन", "Red":"red|लाल"},
    "shape": {"Rectangle":"rectang(?:le|ular)|रेक्टेंगल", "Round":"round|गोल|gol", "Square":"square|स्क्वायर", "Cat Eye":"cat ?eye", "Aviator":"aviator"},
    "size": {"Medium":"medium|मीडियम", "Wide":"wide|वाइड", "Narrow":"narrow", "Extra Wide":"extra wide", "Extra Narrow":"extra narrow"}
}


def extract(text):
    # An unlabelled price might be a salesperson's quote, not a spending limit.
    mentions = list(dict.fromkeys(re.findall(
        r"(?:\S+\s+){0,2}(?:हज़ार|हजार|सौ)(?:\s+\S+){0,3}", text
    )))
    text = text.lower().replace(",", "")
    needs = Needs()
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
    amounts = set()
    for match in re.finditer(r"(?:budget|under|below|up to|upto|बजट|₹|rs\.?|inr)\s*(?:(?:is|of|hai|है)\s*)?[:=]?\s*₹?\s*(\d{1,7})(?![\d.k])|(\d{1,7})\s*(?:rupees|रुपये|तक|तक का|ka budget)", text):
        amounts.add(int(match[1] or match[2]))
    if len(amounts) == 1 and 0 < min(amounts) <= 1000000:
        needs.budget = min(amounts)
    elif amounts:
        warnings.append("Confirm the maximum frame price. Several amounts or an invalid value appeared.")
    return {"needs": needs, "warnings": warnings, "mentions": mentions}
