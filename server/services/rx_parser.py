import re

# Matches optical Rx fields with optional eye qualifier (OD/OS/RE/LE/Right/Left).
RX_FIELD_PATTERN = re.compile(
    r"(?:(?P<eye>od|os|re|le|right\s+eye|left\s+eye|right|left)\s*[:=\-]?\s*)?"
    r"\b(?P<field>sph|sphere|cyl|cylinder|axis)\b"
    r"\s*[:=]?\s*(?P<value>[+-]?\d{1,3}(?:\.\d{1,2})?)",
    re.IGNORECASE,
)

EYE_MAP = {
    "od": "OD",
    "re": "OD",
    "right": "OD",
    "right eye": "OD",
    "os": "OS",
    "le": "OS",
    "left": "OS",
    "left eye": "OS",
}
FIELD_MAP = {
    "sph": "SPH",
    "sphere": "SPH",
    "cyl": "CYL",
    "cylinder": "CYL",
    "axis": "AXIS",
}


def inspect_rx(text: str) -> dict:
    """Parse SPH/CYL/AXIS mentions strictly for conflict & clinical-safety blocking.

    Never marks a prescription as clinically verified.
    """
    values: dict[str, dict[str, list[float]]] = {}
    conflicts: list[str] = []
    out_of_range: list[str] = []
    warnings: list[str] = []

    current_eye = "UNSPEC"
    # Track explicit eye markers immediately preceding groups like "OD SPH -1.5 CYL -0.75 AXIS 90"
    tokens = list(RX_FIELD_PATTERN.finditer(text))
    for match in tokens:
        raw_eye = (match.group("eye") or "").strip().lower()
        if raw_eye:
            current_eye = EYE_MAP.get(raw_eye, "UNSPEC")
        eye_key = EYE_MAP.get(raw_eye, current_eye) if raw_eye else current_eye
        field = FIELD_MAP[match.group("field").lower()]
        try:
            num = float(match.group("value"))
        except ValueError:
            continue

        values.setdefault(eye_key, {}).setdefault(field, []).append(num)

        if field == "AXIS" and not (0 <= num <= 180):
            out_of_range.append(f"{eye_key} AXIS {num:g}° (must be 0–180°)")
        elif field == "SPH" and not (-20 <= num <= 20):
            out_of_range.append(f"{eye_key} SPH {num:+g} (outside -20 to +20)")
        elif field == "CYL" and not (-10 <= num <= 10):
            out_of_range.append(f"{eye_key} CYL {num:+g} (outside -10 to +10)")

    for eye_key, eye_fields in values.items():
        for field, nums in eye_fields.items():
            unique = sorted({round(n, 2) for n in nums})
            if len(unique) > 1:
                formatted = ", ".join(f"{n:g}" for n in unique)
                conflicts.append(f"Conflicting {eye_key} {field} values ({formatted})")
        if "CYL" in eye_fields and "AXIS" not in eye_fields:
            warnings.append(
                f"{eye_key} CYL specified without AXIS — clinical optometrist confirmation required."
            )

    if conflicts:
        warnings.append(
            "Prescription conflict detected: "
            + "; ".join(conflicts)
            + ". Hold frame recommendation for optometrist review."
        )
    if out_of_range:
        warnings.append(
            "Invalid prescription value: "
            + "; ".join(out_of_range)
            + ". Hold recommendation for clinical verification."
        )

    return {
        "detected": bool(values),
        "values": values,
        "conflicts": conflicts,
        "out_of_range": out_of_range,
        "warnings": warnings,
        "requires_clinical_review": bool(conflicts or out_of_range or (values and any("CYL" in f and "AXIS" not in f for f in values.values()))),
    }
