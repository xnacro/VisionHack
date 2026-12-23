from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from server.main import app


class AudioTests(TestCase):
    def test_requires_explicit_consent(self):
        with (
            TemporaryDirectory() as directory,
            patch("server.repositories.audit.AUDIT_DB", Path(directory) / "audit.sqlite3"),
            patch("server.controllers.audio.speech.ready", return_value=True),
            TestClient(app) as client,
        ):
            self.assertEqual(
                client.post("/api/speech?language=hi", content=bytes(64000)).status_code, 403
            )

    @patch("server.controllers.audio.speech.ready", return_value=False)
    def test_voice_disabled(self, _):
        with (
            TemporaryDirectory() as directory,
            patch("server.repositories.audit.AUDIT_DB", Path(directory) / "audit.sqlite3"),
            TestClient(app) as client,
        ):
            self.assertEqual(client.post("/api/speech?consent=true").status_code, 503)

    @patch("server.controllers.audio.speech.ready", return_value=True)
    @patch("server.controllers.audio.speech.transcribe", return_value="black frame")
    def test_audio_bounds(self, transcribe, _):
        with (
            TemporaryDirectory() as directory,
            patch("server.repositories.audit.AUDIT_DB", Path(directory) / "audit.sqlite3"),
            TestClient(app) as client,
        ):
            self.assertEqual(
                client.post("/api/speech?consent=true", content=b"").status_code, 422
            )
            self.assertEqual(
                client.post("/api/speech?consent=true", content=bytes(2000000)).status_code, 413
            )
            reply = client.post("/api/speech?language=hi&consent=true", content=bytes(64000))
            self.assertEqual(reply.status_code, 200)
            self.assertEqual(reply.json()["text"], "black frame")
            self.assertEqual(transcribe.call_args.args[1], "hi")
            header_reply = client.post(
                "/api/speech?language=en",
                headers={"X-Recording-Consent": "true"},
                content=bytes(64000),
            )
            self.assertEqual(header_reply.status_code, 200)

    def test_repetition_loop_filter(self):
        from server.services.speech import _strip_repetition_loops

        self.assertEqual(
            _strip_repetition_loops(
                "I'll be doing this way, I'll be doing this way, I'll be doing this way."
            ),
            "",
        )
        self.assertEqual(_strip_repetition_loops("Thank you for watching."), "")
        self.assertEqual(
            _strip_repetition_loops("Black rectangular frame under 2500"),
            "Black rectangular frame under 2500",
        )
