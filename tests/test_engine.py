import unittest

from server.models.consultation import Needs
from server.services.extraction import extract
from server.services.guards import guard
from server.services.recommendations import decide


class Baseline(unittest.TestCase):
    def setUp(self):
        self.p = dict(
            stock=True, price=2000, color="Black", size="Medium", shape="Rectangle", name="Test"
        )
        self.n = Needs(budget=2000, size="Medium", color="Black", shape="Rectangle", rx="Verified")

    def test_hinglish(self):
        n = extract("Black rectangular chahiye medium budget ₹2,000")["needs"]
        self.assertEqual(n, self.n.model_copy(update={"rx": "Unknown"}))

    def test_hindi(self):
        self.assertEqual(
            extract("काला गोल बजट १५००")["needs"], Needs(color="Black", shape="Round", budget=1500)
        )

    def test_conflict(self):
        n = extract("Black or blue. Budget 1000, budget 2500")["needs"]
        self.assertEqual(n, Needs())

    def test_exact_budget(self):
        self.assertEqual(decide([self.p], self.n)["matches"], [self.p])

    def test_guards(self):
        for k, v in dict(stock=False, price=2100, color="Blue", shape="Oval", size=None).items():
            with self.subTest(k=k):
                self.assertTrue(guard({**self.p, k: v}, self.n))

    def test_incomplete(self):
        for k, v in [("rx", "Unknown"), ("rx", "Missing"), ("size", ""), ("budget", None)]:
            with self.subTest(k=k, v=v):
                self.assertFalse(decide([self.p], self.n.model_copy(update={k: v}))["matches"])

    def test_no_fallback(self):
        self.assertEqual(decide([{**self.p, "stock": False}], self.n)["eligible"], 0)

    def test_quote_is_not_a_budget(self):
        r = extract("फ्रेम दो हजार रुपये")
        self.assertTrue(r["mentions"])
        self.assertIsNone(r["needs"].budget)

    def test_numeric_quote_is_not_a_budget(self):
        result = extract("This frame costs ₹3,200")
        self.assertIsNone(result["needs"].budget)
        self.assertEqual(result["mentions"], ["₹3200"])

    def test_explicit_limit_beats_store_quote(self):
        result = extract("Frame ₹3,200 hai. Budget दो हजार पांच सौ है")
        self.assertEqual(result["needs"].budget, 2500)
        self.assertEqual(result["mentions"], ["₹3200"])

    def test_spoken_limit(self):
        for phrase, price in [
            ("ढाई हज़ार तक", 2500),
            ("budget do hazaar", 2000),
            ("पंद्रह सौ रुपये तक", 1500),
            ("under INR 2,500", 2500),
        ]:
            with self.subTest(phrase=phrase):
                self.assertEqual(extract(phrase)["needs"].budget, price)

    def test_mixed_limits_require_review(self):
        result = extract("budget दो हजार, maximum 3000")
        self.assertIsNone(result["needs"].budget)
        self.assertTrue(result["warnings"])

    def test_punctuation_preserves_words(self):
        self.assertEqual(
            extract("black,medium budget 2,500")["needs"],
            Needs(color="Black", size="Medium", budget=2500),
        )
