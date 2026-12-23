"""Identify proposed spending limits without treating every price as a budget."""
import re

UNITS = {
    "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5,
    "छह": 6, "सात": 7, "आठ": 8, "नौ": 9, "दस": 10, "बारह": 12,
    "पंद्रह": 15, "पच्चीस": 25, "ढाई": 2.5, "डेढ़": 1.5,
    "ek": 1, "do": 2, "teen": 3, "char": 4, "chaar": 4, "paanch": 5,
    "panch": 5, "dhai": 2.5, "dedh": 1.5,
}
WORD = "|".join(UNITS)
PRICE = re.compile(
    rf"(?<![\w.])(?:₹\s*|rs\.?\s*|inr\s*)?"
    rf"(?:(?P<digits>\d{{1,7}})(?!\.\d)|"
    rf"(?P<unit>{WORD})\s+(?P<scale>हजार|हज़ार|hazaar|hazar|सौ|sau)"
    rf"(?:\s+(?P<extra>{WORD})\s+(?:सौ|sau))?)(?!\w)"
    rf"(?:\s*(?:rupees|रुपये|रुपए|rs\.?))?", re.I
)
PREFIX = re.compile(
    r"(?:\b(?:budget|below|under|up to|upto|max|maximum)|बजट)"
    r"\s*(?:(?:is|of|hai|है)\s*)?[:=]?\s*$", re.I
)
SUFFIX = re.compile(r"^\s*(?:तक|tak\b|ka budget\b|का बजट|budget\b)", re.I)


def spending_limit(text):
    amounts, mentions = set(), []
    for match in PRICE.finditer(text):
        left, right = text[:match.start()], text[match.end():]
        explicit = PREFIX.search(left) or SUFFIX.match(right)
        if not explicit:
            if match.group() != match["digits"]:
                mentions.append(match.group())
            continue
        if match["digits"]:
            value = int(match["digits"])
        else:
            scale = 100 if match["scale"] in ("सौ", "sau") else 1000
            value = int(UNITS[match["unit"]] * scale + UNITS.get(match["extra"], 0) * 100)
        amounts.add(value)
    budget = next(iter(amounts)) if len(amounts) == 1 else None
    if budget is not None and not 1 <= budget <= 1000000:
        budget = None
    return budget, list(dict.fromkeys(mentions)), bool(amounts and budget is None)
