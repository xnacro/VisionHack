import re
from datetime import date, timedelta

from .budget import PRICE, amount


def eta_date_label(days: int, today: date | None = None) -> str:
    """Return a human-readable earliest delivery date such as 'Friday, 25 Dec'."""
    target = (today or date.today()) + timedelta(days=max(0, int(days)))
    return target.strftime("%A, %d %b")


def delivery_limit(text):
    if re.search(r"\b(?:tomorrow|kal tak)\b|कल तक", text, re.IGNORECASE):
        return 1
    match = re.search(
        r"(?:within|in|delivery in|अंदर)\s+(\d{1,2})\s*(?:days?|दिन|din)", text, re.IGNORECASE
    )
    if match and 1 <= int(match[1]) <= 30:
        return int(match[1])
    return None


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
