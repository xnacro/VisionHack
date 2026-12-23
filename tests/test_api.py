from unittest import TestCase

from fastapi.testclient import TestClient

from server.main import app


class ConsultationAPI(TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def test_library_and_transcript(self):
        library = self.client.get("/api/library").json()
        first = library["ids"][0]
        self.assertTrue(self.client.get(f"/api/transcripts/{first}").json()["text"])
        self.assertEqual(self.client.get("/api/transcripts/-1").status_code, 404)

    def test_consultation(self):
        demo = self.client.get("/api/library").json()["demo"]
        values = self.client.post("/api/extract", json={"text": demo}).json()["needs"]
        self.assertEqual(self.client.post("/api/check", json=values).json()["matches"], [])
        values["rx"] = "Verified"
        matches = self.client.post("/api/check", json=values).json()["matches"]
        self.assertTrue(matches)
        self.assertTrue(all(p["stock"] and p["price"] <= values["budget"] for p in matches))
        values["budget"] = 1
        self.assertEqual(self.client.post("/api/check", json=values).json()["eligible"], 0)

    def test_validation(self):
        for path, body in [
            ("extract", {"text": ""}),
            ("check", {"rx": "Override"}),
            ("check", {"budget": -10}),
        ]:
            with self.subTest(body=body):
                self.assertEqual(self.client.post("/api/" + path, json=body).status_code, 422)
