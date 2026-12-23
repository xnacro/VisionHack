from unittest import TestCase

from fastapi.testclient import TestClient

from server.main import app


class OfferTests(TestCase):
    def test_offer_is_checked_on_server(self):
        with TestClient(app) as api:
            frame = next(
                p
                for p in api.get("/api/catalog").json()
                if p["stock"] and p["size"] and p["days"] > 1
            )
            needs = dict(size=frame["size"], budget=int(frame["price"]), rx="Verified")

            def check(discount):
                return api.post(
                    "/api/offer",
                    json=dict(
                        product_id=frame["id"], needs=needs, discount=discount, price=0, days=1
                    ),
                ).json()["status"]

            self.assertEqual(check(10), "Eligible")
            self.assertEqual(check(11), "Manager review")
            needs["max_days"] = 1
            self.assertEqual(check(0), "Blocked")
            needs["budget"] = 1
            self.assertEqual(check(100), "Blocked")
