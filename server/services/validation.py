from ..models.consultation import Turn
from ..repositories.reviews import FIELDS, key_for, read
from .context import update


def score_reviews(transcripts, options):
    labels = read()
    results = []
    for key, text in transcripts.items():
        expected = labels.get(key_for(text))
        if expected is None:
            continue
        actual = update(Turn(text=text, speaker="Transcript"), options)["needs"]
        errors = [field for field in FIELDS if expected[field] != getattr(actual, field)]
        results.append({"id": key, "differences": errors})
    return {
        "count": len(results),
        "matched": sum(not r["differences"] for r in results),
        "results": results,
    }
