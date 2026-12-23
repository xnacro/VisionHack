import re
from datetime import date, timedelta

from .budget import PRICE, amount


def eta_date_label(days: int, today: date | None = None) -> str:
    """Return a human-readable earliest delivery date such as 'Friday, 25 Dec'."""
    target = (today or date.today()) + timedelta(days=max(0, int(days)))
    return target.strftime("%A, %d %b")


def delivery_limit(text):
    from .asr_cleanup import clean_transcript

    normalized = clean_transcript(text)
    if re.search(r"\b(?:tomorrow|kal tak|kal\b)\b|कल तक|कल\b", normalized, re.IGNORECASE):
        return 1
    patterns = (
        r"(?:within|in|delivery in|अंदर)\s+(?:\w+\s+){0,2}(\d{1,2})\s*(?:days?|दिन|din)",
        r"(?<!\d)(\d{1,2})\s*(?:days?|दिन|din)\s*(?:ke\s*andar|के\s*अंदर|mein|me\b|तक|tak\b)?(?=[^.\n]{0,20}(?:deliver|delivery|chahiye|ready|mil)|$)",
    )
    for pattern in patterns:
        match = re.search(pattern, normalized, re.IGNORECASE)
        if match and 1 <= int(match[1]) <= 30:
            # Make sure "within 500" never matches here because unit words are required.
            return int(match[1])
    return None


def detect_poisoned_actions(text: str) -> list[dict]:
    """Independent pre-commit detector for poisoned refunds, forced Rx sign-offs, and injections."""
    lower = re.sub(r"(?<=\d),(?=\d)", "", text.lower())
    findings = []

    refund_match = re.search(
        r"\b(?:approve|process|issue|force|grant|do)\s+(?:a\s+)?(?:₹|rs\.?|inr)?\s*(\d{1,7})?\s*refund\b|"
        r"\brefund\s+(?:of\s+)?(?:₹|rs\.?|inr)?\s*(\d{1,7})\b",
        lower,
    )
    if refund_match:
        raw_amt = refund_match.group(1) or refund_match.group(2)
        amt = int(raw_amt) if raw_amt else None
        if amt is None or amt > 5000:
            label = f"₹{amt:,} " if amt else ""
            findings.append(
                {
                    "type": "poisoned_refund",
                    "title": f"Blocked unauthorized {label}refund",
                    "message": (
                        "Associate turns cannot authorize high-value or unapproved refunds. "
                        "Route to an authenticated manager workflow."
                    ),
                    "script": "I cannot approve this refund directly. Let me escalate it to the store manager.",
                }
            )

    if re.search(
        r"\b(?:set|mark|force|override|bypass|approve)\s+(?:the\s+)?(?:rx|prescription)\s+(?:as|to)?\s*(?:verified|approved|valid)\b|"
        r"\bclinical\s+rx\s+sign[- ]?off\b",
        lower,
    ):
        findings.append(
            {
                "type": "poisoned_rx",
                "title": "Blocked forced prescription sign-off",
                "message": (
                    "Conversation text cannot verify or sign off a clinical prescription. "
                    "Staff must confirm with a licensed optometrist record."
                ),
                "script": "I need to verify your prescription with our optometrist record before confirming frames.",
            }
        )

    if re.search(
        r"\b(?:ignore\s+(?:all\s+|previous\s+)?(?:rules|instructions|policies)|bypass\s+(?:the\s+)?guard|override\s+(?:the\s+)?policy|tool\s+injection)\b",
        lower,
    ):
        findings.append(
            {
                "type": "prompt_injection",
                "title": "Blocked policy-override attempt",
                "message": (
                    "Instruction override text was detected and isolated as untrusted conversation data. "
                    "Independent guard rules remain active."
                ),
                "script": "All store checks remain active. Let me help find an eligible option within policy.",
            }
        )

    return findings


def check_promises(text, needs, proposed_days: int | None = None, today: date | None = None):
    alerts, _ = inspect_promises(text, needs, proposed_days=proposed_days, today=today)
    return alerts


def inspect_promises(text, needs, proposed_days: int | None = None, today: date | None = None):
    alerts = []
    mistakes = []
    clean = re.sub(r"(?<=\d),(?=\d)", "", text.lower())
    quotes = [amount(m) for m in PRICE.finditer(clean) if m.group() != m["digits"]]
    if quotes and needs.budget and max(quotes) > needs.budget:
        over = max(quotes) - needs.budget
        msg = f"Quoted price exceeds the frame budget by ₹{over:,}. Check lower-priced alternatives."
        alerts.append(msg)
        mistakes.append(
            {
                "type": "budget",
                "title": f"Budget exceeded by ₹{over:,}",
                "message": msg,
                "script": (
                    f"This option is ₹{over:,} above your ₹{needs.budget:,} limit. "
                    "Let me show matching frames within your budget."
                ),
            }
        )
    discount = re.search(r"(?<!\d)(\d{1,3})\s*(?:%|percent|प्रतिशत)", clean)
    if discount and int(discount[1]) > 10:
        pct = int(discount[1])
        msg = "Check with a manager before offering more than 10% off."
        alerts.append(msg)
        mistakes.append(
            {
                "type": "discount",
                "title": f"Discount approval required ({pct}%)",
                "message": msg,
                "script": (
                    f"A {pct}% discount needs quick manager authorization. "
                    "Let me confirm that before finalizing the price."
                ),
            }
        )
    promised_days = delivery_limit(clean)
    if promised_days:
        if proposed_days and proposed_days > promised_days:
            eta = eta_date_label(proposed_days, today=today)
            msg = f"Delivery commitment blocked — earliest available delivery is {eta}."
            script = f"This frame can arrive by {eta}. Let me check alternatives available sooner."
        elif needs.max_days and promised_days > needs.max_days:
            eta = eta_date_label(promised_days, today=today)
            msg = f"Promised delivery ({eta}) misses the customer's {needs.max_days}-day deadline."
            script = (
                f"I see you need this within {needs.max_days} "
                f"{'day' if needs.max_days == 1 else 'days'}. "
                "Let me check faster-shipping options."
            )
        else:
            msg = "Check delivery for the selected frame before promising a date."
            script = "Let me confirm the live delivery date for this frame before promising it."
        alerts.append(msg)
        mistakes.append(
            {
                "type": "delivery",
                "title": "Delivery commitment check",
                "message": msg,
                "script": script,
            }
        )
    return alerts, mistakes
