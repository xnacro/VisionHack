import re

UNITS = {
    "एक": 1,
    "दो": 2,
    "तीन": 3,
    "चार": 4,
    "पांच": 5,
    "पाँच": 5,
    "छह": 6,
    "सात": 7,
    "आठ": 8,
    "नौ": 9,
    "दस": 10,
    "बारह": 12,
    "पंद्रह": 15,
    "पच्चीस": 25,
    "ढाई": 2.5,
    "डेढ़": 1.5,
    "ek": 1,
    "do": 2,
    "teen": 3,
    "char": 4,
    "chaar": 4,
    "paanch": 5,
    "panch": 5,
    "dhai": 2.5,
    "dedh": 1.5,
}
WORD = "|".join(UNITS)
PRICE = re.compile(
    rf"(?<![\w.])(?:₹\s*|rs\.?\s*|inr\s*)?"
    rf"(?:(?P<digits>\d{{1,7}})(?!\.\d)|"
    rf"(?P<unit>{WORD})\s+(?P<scale>हजार|हज़ार|hazaar|hazar|सौ|sau)"
    rf"(?:\s+(?P<extra>{WORD})\s+(?:सौ|sau))?)(?!\w)"
    rf"(?:\s*(?:rupees|रुपये|रुपए|rs\.?))?",
    re.IGNORECASE,
)
PREFIX = re.compile(
    r"(?:\b(?:budget|below|under|up to|upto|max|maximum|within|less than|around)|बजट)"
    r"\s*(?:(?:is|of|hai|है)\s*)?[:=]?\s*$",
    re.IGNORECASE,
)
SUFFIX = re.compile(
    r"^\s*(?:तक|tak\b|के\s*अंदर|ke\s*andar\b|के\s*नीचे|ke\s*niche\b|ke\s*neeche\b|"
    r"से\s*कम|se\s*kam\b|ka\s*budget\b|का\s*बजट|budget\b|mein\b|me\b)",
    re.IGNORECASE,
)
NON_BUDGET_UNIT = re.compile(
    r"^\s*(?:days?|din|दिन|dekh|hours?|hrs?|hr|घंटे|घंटा|ghante|weeks?|months?|years?|d\b)",
    re.IGNORECASE,
)


def amount(match):
    if match["digits"]:
        return int(match["digits"])
    scale = 100 if match["scale"].lower() in ("सौ", "sau") else 1000
    return int(
        UNITS[match["unit"].lower()] * scale + UNITS.get((match["extra"] or "").lower(), 0) * 100
    )


def spending_limit(text):
    amounts, mentions = set(), []
    for match in PRICE.finditer(text):
        left, right = text[: match.start()], text[match.end() :]
        # Never confuse durations ("within 7 days", "within 3 din") or power ("-1D") with money.
        if NON_BUDGET_UNIT.match(right):
            continue
        has_currency = match.group() != match["digits"]
        # Require minimum realistic frame price when matched purely via weak "within"/"me" cue.
        val = amount(match)
        explicit = PREFIX.search(left) or SUFFIX.match(right)
        if not explicit:
            if has_currency:
                mentions.append(match.group())
            continue
        if not has_currency and val < 100 and not re.search(r"budget|बजट", left + right, re.IGNORECASE):
            continue
        amounts.add(val)
    budget = next(iter(amounts)) if len(amounts) == 1 else None
    if budget is not None and not 1 <= budget <= 1000000:
        budget = None
    return budget, list(dict.fromkeys(mentions)), bool(amounts and budget is None)
