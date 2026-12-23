from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from server.main import app


class AudioTests(TestCase):
    @patch("server.controllers.audio.speech.ready", return_value=False)
    def test_voice_disabled(self, _):
        with TestClient(app) as client:
            self.assertEqual(client.post("/api/speech").status_code, 503)

    @patch("server.controllers.audio.speech.ready", return_value=True)
    @patch("server.controllers.audio.speech.transcribe", return_value="black frame")
    def test_audio_bounds(self, transcribe, _):
        with TestClient(app) as client:
            self.assertEqual(client.post("/api/speech", content=b"").status_code, 422)
            self.assertEqual(client.post("/api/speech", content=bytes(2000000)).status_code, 413)
            reply = client.post("/api/speech?language=hi", content=bytes(64000))
            self.assertEqual(reply.json()["text"], "black frame")
            self.assertEqual(transcribe.call_args.args[1], "hi")
