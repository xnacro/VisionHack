from datetime import date
from unittest import TestCase

from fastapi.testclient import TestClient

from server.main import app
from server.models.consultation import Needs, Turn
from server.services.context import update
from server.services.promises import eta_date_label, inspect_promises
from server.services.signals import extract_context


class CopilotTests(TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def test_office_screen_product_context_extraction(self):
        msg = "Mujhe office ke liye specs chahiye, laptop pe 9 hours kaam karta hu, budget 3000 hai."
        ctx = extract_context(msg)
        self.assertEqual(ctx["purpose"], "Office")
        self.assertEqual(ctx["screen_hours"], 9)
        self.assertEqual(ctx["product_type"], "Eyeglasses")

        turn = update(Turn(text=msg, speaker="Customer"), {})
        self.assertEqual(turn["needs"].budget, 3000)
        self.assertEqual(turn["context"]["purpose"], "Office")
        self.assertEqual(turn["context"]["screen_hours"], 9)
        self.assertIn("prescription", turn["suggested_question"].lower())

    def test_weekday_eta_and_delivery_mistake_script(self):
        base = date(2026, 12, 22)  # Tuesday
        self.assertEqual(eta_date_label(3, today=base), "Friday, 25 Dec")
        needs = Needs(budget=2500, size="Medium", max_days=1, rx="Verified")
        alerts, mistakes = inspect_promises(
            "Delivery tomorrow confirmed.", needs, proposed_days=3, today=base
        )
        self.assertTrue(any("Friday, 25 Dec" in a for a in alerts))
        self.assertEqual(mistakes[0]["type"], "delivery")
        self.assertIn("Friday, 25 Dec", mistakes[0]["script"])

    def test_what_if_simulation_endpoint(self):
        frame = next(
            p
            for p in self.client.get("/api/catalog").json()
            if p["stock"] and p["size"] and p["price"]
        )
        res = self.client.post(
            "/api/simulate",
            json={
                "needs": {"size": frame["size"], "budget": 1, "rx": "Verified"},
                "budget_override": int(frame["price"]) + 500,
                "product_id": frame["id"],
            },
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["before"]["eligible"], 0)
        self.assertGreater(body["after"]["eligible"], 0)
        self.assertEqual(body["offer_delta"]["before_status"], "Blocked")
        self.assertEqual(body["offer_delta"]["after_status"], "Eligible")

    def test_evaluation_lab_coverage_endpoint(self):
        res = self.client.get("/api/evaluate/coverage?include_benchmark=true")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("unlabelled_coverage", data)
        self.assertEqual(data["benchmark_rules"]["exact_matches"], 20)
        self.assertEqual(data["benchmark_rules"]["tested"], 20)
        # Ensure no raw transcript bodies leak into the aggregate report
        self.assertNotIn("text", data["unlabelled_coverage"])

    def test_hinglish_asr_blue_cut_budget_delivery_regression(self):
        noisy = (
            "Haan mujhe Ek within 500 ke andar Ek chashma chaahiye jiska power "
            "minus 1D rahega and ye blue katrilance rahega and within "
            "mujhe 7 dekh karne deliver chaaahiye."
        )
        turn = update(Turn(text=noisy, speaker="Customer"), {})
        self.assertEqual(turn["needs"].budget, 500)
        self.assertEqual(turn["needs"].max_days, 7)
        self.assertEqual(turn["needs"].color, "")
        self.assertEqual(turn["context"]["product_type"], "Eyeglasses")
        self.assertEqual(turn["context"]["lens_coating"], "Blue cut")
        self.assertEqual(turn["context"]["power_mention"], "-1D")

    def test_case_insensitive_guard_and_unified_stock_in_check(self):
        from server.repositories.stock import SimulatedStockProvider, SqliteStockProvider
        from server.services.guards import guard
        from server.services.recommendations import decide
        from pathlib import Path
        from tempfile import TemporaryDirectory

        product = dict(
            id="SKU-CASE",
            name="Upper Color Frame",
            color="BLACK",
            shape="RECTANGLE",
            size="Medium",
            price=1200,
            stock=2,
            days=2,
        )
        needs = Needs(budget=1500, size="Medium", color="Black", shape="Rectangle", rx="Verified")
        self.assertEqual(guard(product, needs), [])
        with TemporaryDirectory() as directory:
            provider = SqliteStockProvider(
                Path(directory) / "stock.sqlite3",
                fallback=SimulatedStockProvider({product["id"]: product}),
            )
            self.assertEqual(decide([product], needs, stock_provider=provider)["eligible"], 1)
            provider.upsert(product["id"], "default", available_qty=0, eta_days=2, source="feed")
            self.assertEqual(decide([product], needs, stock_provider=provider)["eligible"], 0)
