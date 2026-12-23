from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from server.models.consultation import Needs
from server.repositories.reviews import save
from server.services.validation import score_reviews


class ReviewTests(TestCase):
    def test_score_tracks_corrections_and_skips_replaced_data(self):
        with (
            TemporaryDirectory() as directory,
            patch("server.repositories.reviews.REVIEWS", Path(directory) / "demo.sqlite3"),
        ):
            examples = {1: "Black frame", 2: "Medium frame"}
            self.assertEqual(score_reviews(examples, {})["count"], 0)
            save(examples[1], Needs(color="Brown"))
            self.assertEqual(score_reviews(examples, {})["results"][0]["differences"], ["color"])
            save(examples[1], Needs(color="Black"))
            results = score_reviews(examples, {})
            self.assertEqual((results["count"], results["matched"]), (1, 1))
            self.assertEqual(score_reviews({1: "Different case"}, {})["count"], 0)
