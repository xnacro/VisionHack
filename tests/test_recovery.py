from unittest import TestCase

from server.models.consultation import Needs, Offer
from server.services.recovery import compare


class RecoveryTests(TestCase):
    def setUp(self):
        self.needs = Needs(budget=2500, max_days=1, size="Medium", rx="Verified")
        self.offer = Offer(needs=self.needs, product_id="A")
        self.frame = dict(id="A", price=3200, size="Medium", shape="Round",
                          color="Black", stock=0, days=4)
        self.other = dict(self.frame, id="B", stock=2, price=2000, days=1)

    def test_rank_keeps_fit_and_style(self):
        cheap = dict(self.other, id="C", color="Blue", price=1100)
        late = dict(self.other, id="D", days=3)
        result = compare([cheap, self.other, late], self.frame, self.offer)
        self.assertEqual(len(result["reasons"]), 3)
        self.assertEqual(result["eligible_alternatives"], 2)
        best = result["alternatives"][0]
        self.assertEqual(best["product"]["id"], "B")
        self.assertEqual((best["difference"], best["earlier"]), (1200, 3))

    def test_no_unsafe_replacement(self):
        for field, value in [("stock", 0), ("price", 2600), ("size", "Narrow"), ("days", 2)]:
            candidate = dict(self.other, **{field: value})
            self.assertFalse(compare([candidate], self.frame, self.offer)["alternatives"])

    def test_no_bypass_on_unverified_rx(self):
        self.offer.needs.rx = "Unknown"
        self.assertFalse(compare([self.other], self.frame, self.offer)["alternatives"])
