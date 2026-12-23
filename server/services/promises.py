import re

from .budget import PRICE, amount


def delivery_limit(text):
    if re.search(r"\b(?:tomorrow|kal tak)\b|कल तक", text, re.IGNORECASE):
        return 1
    match = re.search(
        r"(?:within|in|delivery in|अंदर)\s+(\d{1,2})\s*(?:days?|दिन|din)", text, re.IGNORECASE
    )
    if match and 1 <= int(match[1]) <= 30:
        return int(match[1])
    return None


def check_promises(text, needs):
    alerts = []
    text = re.sub(r"(?<=\d),(?=\d)", "", text.lower())
    quotes = [amount(m) for m in PRICE.finditer(text) if m.group() != m["digits"]]
    if quotes and needs.budget and max(quotes) > needs.budget:
        over = max(quotes) - needs.budget
        alerts.append(
            f"Quoted price exceeds the frame budget by ₹{over:,}. Check lower-priced alternatives."
        )
    discount = re.search(r"(?<!\d)(\d{1,3})\s*(?:%|percent|प्रतिशत)", text)
    if discount and int(discount[1]) > 10:
        alerts.append("Check with a manager before offering more than 10% off.")
    if delivery_limit(text):
        alerts.append("Check delivery for the selected frame before promising a date.")
    return alerts
