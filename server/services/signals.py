import re

PURPOSE_PATTERNS = {
    "Office": r"\b(?:office|work|laptop|computer|desktop|coding|meetings?)\b|ऑफिस|दफ्तर|लैपटॉप|काम",
    "Reading": r"\b(?:reading|study|books?|padhai)\b|पढ़ाई|पढ़ने|किताब",
    "Driving": r"\b(?:driving|drive|car|bike|night drive|gaadi)\b|ड्राइविंग|गाड़ी",
    "Outdoor": r"\b(?:outdoor|sunlight|sun|travel|beach)\b|धूप|बाहर",
    "Gaming": r"\b(?:gaming|games?)\b|गेमिंग",
}

PRODUCT_PATTERNS = {
    "Sunglasses": r"\b(?:sunglasses|shades|sun\s+glasses|dhoop\s+ka\s+chashma)\b|धूप\s+का\s+चश्मा",
    "Eyeglasses": r"\b(?:eyeglasses|specs|spectacles|chashma|optical|power\s+glasses)\b|चश्मा|ऐनक",
}

HOURS_PATTERN = re.compile(
    r"(?:(?P<before_ctx>laptop|screen|computer|pc|desktop|work|phone|ऑफिस|लैपटॉप|स्क्रीन)[^.\n\d]{0,20})?"
    r"(?<!\d)(?P<hours>\d{1,2})\s*(?:hours?|hrs?|hr|घंटे|घंटा|ghante|ghanta)\b",
    re.IGNORECASE,
)


def extract_context(text: str) -> dict:
    """Extract advisory conversation cues without polluting strict catalog filter Needs."""
    lower = text.lower()
    purpose = ""
    for label, pattern in PURPOSE_PATTERNS.items():
        if re.search(pattern, lower, re.IGNORECASE):
            purpose = label
            break

    product_type = ""
    for label, pattern in PRODUCT_PATTERNS.items():
        if re.search(pattern, lower, re.IGNORECASE):
            product_type = label
            break

    screen_hours = None
    for match in HOURS_PATTERN.finditer(text):
        hrs = int(match.group("hours"))
        if not 1 <= hrs <= 24:
            continue
        has_screen_cue = bool(match.group("before_ctx")) or bool(
            re.search(
                r"\b(?:laptop|screen|computer|pc|desktop|monitor|phone|work)\b|लैपटॉप|स्क्रीन|काम",
                lower,
                re.IGNORECASE,
            )
        )
        if has_screen_cue:
            screen_hours = hrs
            break

    return {
        "purpose": purpose,
        "screen_hours": screen_hours,
        "product_type": product_type,
    }


def next_question(needs, context: dict | None = None) -> str:
    ctx = context or {}
    if needs.rx == "Missing":
        return "Would you like to book a quick in-store eye test first?"
    if needs.rx == "Unknown":
        return "Do you already have a current prescription, or do you need an eye test?"
    if needs.budget is None:
        return "What maximum budget did you have in mind for the frame alone?"
    if not needs.size:
        return "What frame fit feels most comfortable — Narrow, Medium, or Wide?"
    if not needs.shape and not needs.color:
        if ctx.get("purpose") == "Office":
            return "For office wear, do you prefer subtle dark or transparent frames, and any shape?"
        return "Do you have a preferred frame shape or color?"
    if needs.max_days is None:
        return "When do you need the glasses ready?"
    return "Would you like to compare the top matching frames side by side?"
